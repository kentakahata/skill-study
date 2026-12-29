package store

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
)

// MaxImport limits the uploaded file; maxUnpacked, what it may expand to.
const (
	MaxImport   = 200 << 20
	maxUnpacked = 1 << 30
)

// Export writes a .zip with one workspace, or with all of them when wsID is
// empty. It has the same structure as the knowledge folder, so it can be
// imported back, opened by hand or sent to an AI tool.
func (s *Store) Export(w io.Writer, wsID string) error {
	list, err := s.ListWorkspaces()
	if err != nil {
		return err
	}
	if wsID != "" {
		found := false
		for _, ws := range list {
			if ws.ID == wsID {
				list, found = []WorkspaceInfo{ws}, true
				break
			}
		}
		if !found {
			return ErrNotFound
		}
	}
	z := zip.NewWriter(w)
	add := func(p string) error {
		rel, err := filepath.Rel(s.root, p)
		if err != nil {
			return err
		}
		data, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		f, err := z.Create(filepath.ToSlash(rel))
		if err != nil {
			return err
		}
		_, err = f.Write(data)
		return err
	}

	var texts strings.Builder // to find which shared images are used
	for _, ws := range list {
		err := walkFiles(s.wsDir(ws.ID), func(p string) error {
			if wsID != "" && strings.HasSuffix(p, ".md") {
				if data, err := os.ReadFile(p); err == nil {
					texts.Write(data)
				}
			}
			return add(p)
		})
		if err != nil {
			return err
		}
	}
	used := texts.String()
	err = walkFiles(filepath.Join(s.root, "assets"), func(p string) error {
		if wsID != "" {
			rel, _ := filepath.Rel(s.root, p)
			if !strings.Contains(used, "/"+filepath.ToSlash(rel)) {
				return nil
			}
		}
		return add(p)
	})
	if err != nil {
		return err
	}
	if p := filepath.Join(s.root, "AGENTS.md"); fileExists(p) {
		if err := add(p); err != nil {
			return err
		}
	}
	return z.Close()
}

// walkFiles visits the regular files under dir, skipping hidden ones.
func walkFiles(dir string, visit func(p string) error) error {
	return filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		if err != nil {
			return err
		}
		if p != dir && strings.HasPrefix(d.Name(), ".") {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if !d.Type().IsRegular() {
			return nil
		}
		return visit(p)
	})
}

func fileExists(p string) bool {
	info, err := os.Stat(p)
	return err == nil && !info.IsDir()
}

// importable reports whether a path inside a workspace folder belongs to the format.
func importable(rel string) bool {
	if rel == "map.json" || rel == "layout.json" {
		return true
	}
	parts := strings.Split(rel, "/")
	if len(parts) < 3 || parts[0] != "topics" || !ValidID(parts[1]) {
		return false
	}
	if len(parts) == 3 {
		return strings.HasSuffix(parts[2], ".md") && isTopicFile(strings.TrimSuffix(parts[2], ".md"))
	}
	return parts[2] == "images" && safeImage(rel)
}

func safeImage(rel string) bool {
	if strings.Contains(rel, ":") || !filepath.IsLocal(filepath.FromSlash(rel)) {
		return false
	}
	for _, part := range strings.Split(rel, "/") {
		if part == "" || strings.HasPrefix(part, ".") {
			return false
		}
	}
	return imageExts[strings.ToLower(path.Ext(rel))]
}

// Import adds the workspaces of a .zip as new ones. Nothing that already
// exists is changed: a workspace with a taken ID or name gets a number.
func (s *Store) Import(data []byte) ([]WorkspaceInfo, error) {
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, invalid("o arquivo não é um .zip válido")
	}
	files := map[string]*zip.File{}
	var roots []string // folders with a map.json
	for _, f := range z.File {
		name := strings.TrimPrefix(strings.ReplaceAll(f.Name, "\\", "/"), "./")
		if f.FileInfo().IsDir() || strings.HasPrefix(name, ".") || strings.Contains(name, "/.") {
			continue
		}
		files[name] = f
		if path.Base(name) == "map.json" {
			roots = append(roots, strings.TrimSuffix(name, "map.json"))
		}
	}
	if len(roots) == 0 {
		return nil, invalid("nenhum espaço encontrado no .zip (falta o map.json)")
	}
	sort.Strings(roots)

	stage, err := os.MkdirTemp(s.root, ".tmp-import-*")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(stage)

	left := int64(maxUnpacked)
	extract := func(f *zip.File, dst string) error {
		r, err := f.Open()
		if err != nil {
			return invalid("não foi possível ler %q no .zip: %v", f.Name, err)
		}
		defer r.Close()
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return err
		}
		out, err := os.OpenFile(dst, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
		if err != nil {
			return err
		}
		n, err := io.Copy(out, io.LimitReader(r, left+1))
		if cerr := out.Close(); err == nil {
			err = cerr
		}
		if err != nil {
			return invalid("não foi possível ler %q no .zip: %v", f.Name, err)
		}
		if left -= n; left < 0 {
			return invalid("o conteúdo do .zip é grande demais")
		}
		return nil
	}

	// Everything is unpacked and validated before anything becomes visible.
	type staged struct {
		dir, id string
		raw     []byte
		m       Map
	}
	var ready []staged
	for i, root := range roots {
		st := staged{dir: filepath.Join(stage, fmt.Sprint(i))}
		for name, f := range files {
			rel, ok := strings.CutPrefix(name, root)
			if !ok || !importable(rel) {
				continue
			}
			if err := extract(f, filepath.Join(st.dir, filepath.FromSlash(rel))); err != nil {
				return nil, err
			}
		}
		if st.raw, err = os.ReadFile(filepath.Join(st.dir, "map.json")); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(st.raw, &st.m); err != nil {
			return nil, invalid("%smap.json não é um JSON válido: %v", root, err)
		}
		if err := ValidateMap(&st.m); err != nil {
			return nil, invalid("%smap.json: %v", root, err)
		}
		if st.id = path.Base(root); !ValidID(st.id) {
			st.id = Slugify(st.m.Name)
		}
		if strings.TrimSpace(st.m.Name) == "" {
			st.m.Name = st.id
		}
		ready = append(ready, st)
	}
	assets := filepath.Join(stage, "assets")
	for name, f := range files {
		// "assets/" sits next to "workspaces/", possibly inside a parent folder.
		for _, root := range roots {
			before, _, ok := strings.Cut(root, "workspaces/")
			if !ok {
				continue
			}
			rel, isAsset := strings.CutPrefix(name, before+"assets/")
			if !isAsset || !safeImage(rel) {
				continue
			}
			if err := extract(f, filepath.Join(assets, filepath.FromSlash(rel))); err != nil {
				return nil, err
			}
			break
		}
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	existing, err := s.ListWorkspaces()
	if err != nil {
		return nil, err
	}
	names := map[string]bool{}
	for _, ws := range existing {
		names[strings.ToLower(ws.Name)] = true
	}
	added := []WorkspaceInfo{}
	for _, st := range ready {
		id, name := st.id, st.m.Name
		for n := 2; ; n++ {
			if _, err := os.Stat(s.wsDir(id)); errors.Is(err, os.ErrNotExist) {
				break
			}
			id = fmt.Sprintf("%s-%d", st.id, n)
		}
		for n := 2; names[strings.ToLower(name)]; n++ {
			name = fmt.Sprintf("%s (%d)", st.m.Name, n)
		}
		names[strings.ToLower(name)] = true
		if name != st.m.Name {
			if err := renameMap(filepath.Join(st.dir, "map.json"), st.raw, name); err != nil {
				return added, err
			}
		}
		if err := renameRetry(st.dir, s.wsDir(id)); err != nil {
			return added, err
		}
		if err := s.ensureTopicDirs(id, st.m.Topics); err != nil {
			return added, err
		}
		added = append(added, WorkspaceInfo{ID: id, Name: name})
	}
	// Shared images already in the folder are kept as they are.
	err = walkFiles(assets, func(p string) error {
		rel, err := filepath.Rel(stage, p)
		if err != nil {
			return err
		}
		dst := filepath.Join(s.root, rel)
		if _, err := os.Stat(dst); err == nil {
			return nil
		}
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return err
		}
		return renameRetry(p, dst)
	})
	return added, err
}

// renameMap changes only the name in a map.json, keeping every other field.
func renameMap(p string, raw []byte, name string) error {
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil {
		return err
	}
	quoted, err := json.Marshal(name)
	if err != nil {
		return err
	}
	fields["name"] = quoted
	out, err := json.Marshal(fields)
	if err != nil {
		return err
	}
	if out, err = formatJSON(out); err != nil {
		return err
	}
	return writeAtomic(p, out)
}
