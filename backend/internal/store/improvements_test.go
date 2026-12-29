package store

import (
	"archive/zip"
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func write(t *testing.T, s *Store, ws, topic, name, text string) {
	t.Helper()
	if _, err := s.WriteTopicFile(ws, topic, name, text, "", true); err != nil {
		t.Fatal(err)
	}
}

func TestSearchIgnoresAccentsAndCase(t *testing.T) {
	s, ws := storeWithTopic(t)
	write(t, s, ws, "rag", "notes", "Minha dúvida: a recuperação falha com siglas.")

	for query, want := range map[string]string{
		"rag":             "",      // title
		"RECUPERACAO":     "notes", // no accents
		"dúvida siglas":   "notes", // every word
		"rag recuperação": "notes", // one word in the title, another in the text
	} {
		hits, err := s.Search(query)
		if err != nil || len(hits) != 1 || hits[0].Topic != "rag" || hits[0].File != want {
			t.Errorf("Search(%q) = %+v, %v", query, hits, err)
		}
	}
	for _, query := range []string{"", "  ", "siglas inexistente"} {
		if hits, _ := s.Search(query); len(hits) != 0 {
			t.Errorf("Search(%q) = %+v", query, hits)
		}
	}
}

func TestHistoryKeepsWhatWasReplaced(t *testing.T) {
	s, ws := storeWithTopic(t)
	texts := func() []string {
		t.Helper()
		list, err := s.ListVersions(ws, "rag", "notes")
		if err != nil {
			t.Fatal(err)
		}
		out := []string{}
		for _, v := range list {
			text, err := s.ReadVersion(ws, "rag", "notes", v.ID)
			if err != nil {
				t.Fatal(err)
			}
			out = append(out, v.Origin+":"+text)
		}
		return out
	}
	expect := func(want ...string) {
		t.Helper()
		got := texts()
		if len(got) != len(want) {
			t.Fatalf("versions = %q, want %q", got, want)
		}
		for i := range want {
			if got[i] != want[i] {
				t.Fatalf("versions = %q, want %q", got, want)
			}
		}
	}
	expect()
	write(t, s, ws, "rag", "notes", "primeira frase")
	write(t, s, ws, "rag", "notes", "primeira frase completa")
	expect("app:primeira frase completa") // one editing session, one version

	write(t, s, ws, "rag", "notes", "x")
	expect("app:x", "app:primeira frase completa") // large removal

	// An external edit not seen by the watcher yet is recorded before being replaced.
	os.WriteFile(filepath.Join(s.topicDir(ws, "rag"), "notes.md"), []byte("da IA"), 0o644)
	write(t, s, ws, "rag", "notes", "minha")
	expect("app:minha", "externa:da IA", "app:x", "app:primeira frase completa")

	// Restoring never merges into the current session.
	files, _ := s.ReadTopicFiles(ws, "rag")
	if _, err := s.RestoreTopicFile(ws, "rag", "notes", "da IA", files["notes"].Version); err != nil {
		t.Fatal(err)
	}
	expect("app:da IA", "app:minha", "externa:da IA", "app:x", "app:primeira frase completa")

	if _, err := s.ReadVersion(ws, "rag", "notes", "../../../config"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("traversal: %v", err)
	}
	// Deleting the topic takes the history along.
	if err := s.TrashTopic(ws, "rag"); err != nil {
		t.Fatal(err)
	}
	expect()
}

func TestHistoryIsLimited(t *testing.T) {
	s, ws := storeWithTopic(t)
	for i := 0; i < maxVersions+5; i++ {
		s.record(ws, "rag", "notes", bytes.Repeat([]byte("a"), i+1), OriginExternal, false)
	}
	list, _ := s.ListVersions(ws, "rag", "notes")
	if len(list) != maxVersions {
		t.Fatalf("%d versions", len(list))
	}
	if text, _ := s.ReadVersion(ws, "rag", "notes", list[0].ID); len(text) != maxVersions+5 {
		t.Fatalf("the newest version was lost: %d", len(text))
	}
}

func TestExportThenImport(t *testing.T) {
	s, ws := storeWithTopic(t)
	write(t, s, ws, "rag", "notes", "anotação original")
	write(t, s, ws, "rag", "content", "# RAG\n![a](/assets/usada.png) ![b](images/b.png)")
	put := func(rel string) {
		p := filepath.Join(s.Root(), filepath.FromSlash(rel))
		os.MkdirAll(filepath.Dir(p), 0o755)
		os.WriteFile(p, []byte("img"), 0o644)
	}
	put("assets/usada.png")
	put("assets/outra.png")
	put("workspaces/" + ws + "/topics/rag/images/b.png")

	var buf bytes.Buffer
	if err := s.Export(&buf, ws); err != nil {
		t.Fatal(err)
	}
	if err := s.Export(&bytes.Buffer{}, "nao-existe"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("missing workspace: %v", err)
	}

	// Same folder: a copy is created and the original stays untouched.
	write(t, s, ws, "rag", "notes", "anotação nova")
	added, err := s.Import(buf.Bytes())
	if err != nil || len(added) != 1 || added[0].ID != "ia-2" || added[0].Name != "IA (2)" {
		t.Fatalf("import = %+v, %v", added, err)
	}
	files, _ := s.ReadTopicFiles(ws, "rag")
	copied, _ := s.ReadTopicFiles("ia-2", "rag")
	if files["notes"].Text != "anotação nova" || copied["notes"].Text != "anotação original" {
		t.Fatalf("notes = %q / %q", files["notes"].Text, copied["notes"].Text)
	}

	// Another computer.
	other := newStore(t)
	if added, err = other.Import(buf.Bytes()); err != nil || added[0].ID != ws || added[0].Name != "IA" {
		t.Fatalf("import = %+v, %v", added, err)
	}
	for rel, want := range map[string]bool{
		"assets/usada.png": true, "assets/outra.png": false, "workspaces/ia/topics/rag/images/b.png": true,
	} {
		if got := fileExists(filepath.Join(other.Root(), filepath.FromSlash(rel))); got != want {
			t.Errorf("%s: exists = %v", rel, got)
		}
	}
}

func TestImportRejectsBadFiles(t *testing.T) {
	s := newStore(t)
	pack := func(files map[string]string) []byte {
		var buf bytes.Buffer
		z := zip.NewWriter(&buf)
		for name, text := range files {
			f, _ := z.Create(name)
			f.Write([]byte(text))
		}
		z.Close()
		return buf.Bytes()
	}
	var ve *ValidationError
	for name, data := range map[string][]byte{
		"not a zip":   []byte("olá"),
		"no map":      pack(map[string]string{"a.txt": "x"}),
		"invalid map": pack(map[string]string{"ia/map.json": `{"version":1,"topics":[{"id":"../x","title":"x"}]}`}),
	} {
		if _, err := s.Import(data); !errors.As(err, &ve) {
			t.Errorf("%s: %v", name, err)
		}
	}
	// Files outside the format, including path traversal, are left out.
	added, err := s.Import(pack(map[string]string{
		"map.json":                       `{"version":1,"name":"Física","topics":[{"id":"a","title":"A"}],"links":[]}`,
		"../fora.md":                     "x",
		"topics/a/../../../../fora.md":   "x",
		"topics/a/images/../../fora.png": "x",
		"topics/a/virus.exe":             "x",
		"topics/a/notes.md":              "ok",
	}))
	if err != nil || len(added) != 1 || added[0].ID != "fisica" {
		t.Fatalf("import = %+v, %v", added, err)
	}
	var found []string
	walkFiles(filepath.Dir(s.Root()), func(p string) error {
		if b := filepath.Base(p); b == "fora.md" || b == "fora.png" || b == "virus.exe" {
			found = append(found, p)
		}
		return nil
	})
	if len(found) > 0 {
		t.Fatalf("unexpected files: %v", found)
	}
	if entries, _ := filepath.Glob(filepath.Join(s.Root(), ".tmp-*")); len(entries) > 0 {
		t.Fatalf("leftovers: %v", entries)
	}
}
