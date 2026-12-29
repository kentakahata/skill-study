// Package store reads and writes the knowledge folder, which is the source of truth.
//
//	knowledge/
//	  config.json
//	  workspaces/<workspace-id>/
//	    map.json        semantic structure: topics, hierarchy and links (edited by people and AI tools)
//	    layout.json     visual state: layout mode, manual positions, collapsed topics (edited by the app)
//	    topics/<topic-id>/content.md, notes.md, references.md
//	  .trash/           deleted topics are moved here, never erased
//	  .history/         earlier versions of the study files
package store

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

var ErrNotFound = errors.New("não encontrado")

// ValidationError marks a request whose data is invalid (HTTP 400).
type ValidationError struct{ Msg string }

func (e *ValidationError) Error() string { return e.Msg }

func invalid(format string, args ...any) error {
	return &ValidationError{Msg: fmt.Sprintf(format, args...)}
}

// Topic and Link describe only the fields the store validates. The JSON
// written to disk is the one received, so extra fields added by people or
// AI tools are preserved.
type Topic struct {
	ID     string `json:"id"`
	Title  string `json:"title"`
	Parent string `json:"parent,omitempty"`
}

type Link struct {
	From  string `json:"from"`
	To    string `json:"to"`
	Label string `json:"label,omitempty"`
}

type Map struct {
	Version int     `json:"version"`
	Name    string  `json:"name"`
	Topics  []Topic `json:"topics"`
	Links   []Link  `json:"links"`
}

type Layout struct {
	Mode      string              `json:"mode"`
	Positions map[string]Position `json:"positions"`
	Collapsed []string            `json:"collapsed"`
}

type Position struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type WorkspaceInfo struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type Store struct {
	root string
	mu   sync.Mutex

	ownMu sync.Mutex
	own   map[string]string // path -> version of the last write made by the store
}

// New opens (and if needed initializes) the knowledge folder at root.
func New(root string) (*Store, error) {
	abs, err := filepath.Abs(root)
	if err != nil {
		return nil, err
	}
	s := &Store{root: abs, own: map[string]string{}}
	if err := os.MkdirAll(s.workspacesDir(), 0o755); err != nil {
		return nil, err
	}
	if _, err := createIfMissing(filepath.Join(abs, "config.json"), "{\n  \"version\": 1\n}\n"); err != nil {
		return nil, err
	}
	return s, nil
}

func (s *Store) Root() string { return s.root }

func (s *Store) workspacesDir() string { return filepath.Join(s.root, "workspaces") }

func (s *Store) wsDir(id string) string { return filepath.Join(s.workspacesDir(), id) }

// ListWorkspaces returns every folder in workspaces/ that has a map.json, sorted by name.
func (s *Store) ListWorkspaces() ([]WorkspaceInfo, error) {
	entries, err := os.ReadDir(s.workspacesDir())
	if err != nil {
		return nil, err
	}
	list := []WorkspaceInfo{}
	for _, e := range entries {
		if !e.IsDir() || !ValidID(e.Name()) {
			continue
		}
		m, err := s.readMap(e.Name())
		if err != nil {
			continue // folder without a readable map.json is not a workspace
		}
		name := m.Name
		if name == "" {
			name = e.Name()
		}
		list = append(list, WorkspaceInfo{ID: e.Name(), Name: name})
	}
	sort.Slice(list, func(i, j int) bool {
		return strings.ToLower(list[i].Name) < strings.ToLower(list[j].Name)
	})
	return list, nil
}

// CreateWorkspace creates an empty workspace and returns its generated ID.
func (s *Store) CreateWorkspace(name string) (WorkspaceInfo, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return WorkspaceInfo{}, invalid("o nome do espaço é obrigatório")
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	base := Slugify(name)
	id := base
	for n := 2; ; n++ {
		if _, err := os.Stat(s.wsDir(id)); errors.Is(err, os.ErrNotExist) {
			break
		}
		id = fmt.Sprintf("%s-%d", base, n)
	}
	m, _ := json.Marshal(Map{Version: 1, Name: name, Topics: []Topic{}, Links: []Link{}})
	if err := s.writeJSON(filepath.Join(s.wsDir(id), "map.json"), m); err != nil {
		return WorkspaceInfo{}, err
	}
	if err := os.MkdirAll(filepath.Join(s.wsDir(id), "topics"), 0o755); err != nil {
		return WorkspaceInfo{}, err
	}
	return WorkspaceInfo{ID: id, Name: name}, nil
}

// GetWorkspace returns map.json and layout.json as raw JSON.
// A missing layout.json is reported as an empty layout.
func (s *Store) GetWorkspace(id string) (mapRaw, layoutRaw json.RawMessage, err error) {
	if !ValidID(id) {
		return nil, nil, ErrNotFound
	}
	mapRaw, err = os.ReadFile(filepath.Join(s.wsDir(id), "map.json"))
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil, ErrNotFound
	}
	if err != nil {
		return nil, nil, err
	}
	// The file may have been edited by hand or by an AI tool: report problems
	// clearly instead of showing a broken map.
	var m Map
	if err := json.Unmarshal(mapRaw, &m); err != nil {
		return nil, nil, invalid("map.json de %q não é um JSON válido: %v", id, err)
	}
	if err := ValidateMap(&m); err != nil {
		return nil, nil, invalid("map.json de %q: %v", id, err)
	}
	s.mu.Lock()
	err = s.ensureTopicDirs(id, m.Topics)
	s.mu.Unlock()
	if err != nil {
		return nil, nil, err
	}
	layoutRaw, err = os.ReadFile(filepath.Join(s.wsDir(id), "layout.json"))
	if errors.Is(err, os.ErrNotExist) || (err == nil && !json.Valid(layoutRaw)) {
		layoutRaw, err = []byte(`{"mode":"auto","positions":{},"collapsed":[]}`), nil
	}
	return mapRaw, layoutRaw, err
}

// SaveMap validates and writes map.json, then makes sure every topic has its folder.
func (s *Store) SaveMap(id string, raw []byte) error {
	if !ValidID(id) {
		return ErrNotFound
	}
	var m Map
	if err := json.Unmarshal(raw, &m); err != nil {
		return invalid("map.json inválido: %v", err)
	}
	if err := ValidateMap(&m); err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := os.Stat(filepath.Join(s.wsDir(id), "map.json")); err != nil {
		return ErrNotFound
	}
	if err := s.writeJSON(filepath.Join(s.wsDir(id), "map.json"), raw); err != nil {
		return err
	}
	return s.ensureTopicDirs(id, m.Topics)
}

// SaveLayout validates and writes layout.json.
func (s *Store) SaveLayout(id string, raw []byte) error {
	if !ValidID(id) {
		return ErrNotFound
	}
	var l Layout
	if err := json.Unmarshal(raw, &l); err != nil {
		return invalid("layout.json inválido: %v", err)
	}
	if l.Mode != "auto" && l.Mode != "free" {
		return invalid("modo de layout desconhecido: %q", l.Mode)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := os.Stat(filepath.Join(s.wsDir(id), "map.json")); err != nil {
		return ErrNotFound
	}
	return s.writeJSON(filepath.Join(s.wsDir(id), "layout.json"), raw)
}

// TrashTopic moves a topic folder to .trash/<workspace>/<topic>-<timestamp>.
// The caller removes the topic from map.json; nothing is erased from disk.
func (s *Store) TrashTopic(wsID, topicID string) error {
	if !ValidID(wsID) || !ValidID(topicID) {
		return ErrNotFound
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	src := filepath.Join(s.wsDir(wsID), "topics", topicID)
	if _, err := os.Stat(src); errors.Is(err, os.ErrNotExist) {
		return nil // nothing on disk to keep
	}
	dstDir := filepath.Join(s.root, ".trash", wsID)
	if err := os.MkdirAll(dstDir, 0o755); err != nil {
		return err
	}
	dst := filepath.Join(dstDir, topicID+"-"+time.Now().Format("20060102-150405"))
	if err := renameRetry(src, dst); err != nil {
		return err
	}
	// The history goes along, so a future topic with the same ID starts clean.
	history := filepath.Join(s.root, ".history", wsID, topicID)
	if _, err := os.Stat(history); err == nil {
		return renameRetry(history, filepath.Join(dst, ".history"))
	}
	return nil
}

// EnsureAll creates missing topic folders for every workspace and records in
// the history what changed while the app was closed (run at startup).
func (s *Store) EnsureAll() error {
	list, err := s.ListWorkspaces()
	if err != nil {
		return err
	}
	for _, w := range list {
		m, err := s.readMap(w.ID)
		if err != nil {
			continue
		}
		if ValidateMap(m) != nil {
			continue // reported when the workspace is opened
		}
		s.mu.Lock()
		err = s.ensureTopicDirs(w.ID, m.Topics)
		for _, t := range m.Topics {
			s.recordCurrent(w.ID, t.ID)
		}
		s.mu.Unlock()
		if err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) readMap(id string) (*Map, error) {
	raw, err := os.ReadFile(filepath.Join(s.wsDir(id), "map.json"))
	if err != nil {
		return nil, err
	}
	var m Map
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil, err
	}
	return &m, nil
}

func (s *Store) ensureTopicDirs(wsID string, topics []Topic) error {
	for _, t := range topics {
		dir := filepath.Join(s.wsDir(wsID), "topics", t.ID)
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
		files := map[string]string{
			"content.md":    "# " + t.Title + "\n",
			"notes.md":      "",
			"references.md": "",
		}
		for name, content := range files {
			if err := s.createIfMissing(filepath.Join(dir, name), content); err != nil {
				return err
			}
		}
	}
	return nil
}

// ValidateMap checks IDs, titles, parents (no cycles) and links.
// A link target may be "<workspace>:<topic>" to point at another workspace.
func ValidateMap(m *Map) error {
	if m.Version != 1 {
		return invalid("versão de map.json não suportada: %d", m.Version)
	}
	ids := make(map[string]*Topic, len(m.Topics))
	for i := range m.Topics {
		t := &m.Topics[i]
		if !ValidID(t.ID) {
			return invalid("id de tópico inválido: %q", t.ID)
		}
		if strings.TrimSpace(t.Title) == "" {
			return invalid("o tópico %q não tem título", t.ID)
		}
		if ids[t.ID] != nil {
			return invalid("id de tópico repetido: %q", t.ID)
		}
		ids[t.ID] = t
	}
	for _, t := range m.Topics {
		seen := map[string]bool{t.ID: true}
		for p := t.Parent; p != ""; p = ids[p].Parent {
			if ids[p] == nil {
				return invalid("o tópico %q aponta para um pai inexistente: %q", t.ID, p)
			}
			if seen[p] {
				return invalid("hierarquia circular envolvendo %q", t.ID)
			}
			seen[p] = true
		}
	}
	for _, l := range m.Links {
		if ids[l.From] == nil {
			return invalid("conexão parte de um tópico inexistente: %q", l.From)
		}
		if ws, topic, cross := strings.Cut(l.To, ":"); cross {
			if !ValidID(ws) || !ValidID(topic) {
				return invalid("destino de conexão inválido: %q", l.To)
			}
		} else if ids[l.To] == nil {
			return invalid("conexão aponta para um tópico inexistente: %q", l.To)
		}
		if l.From == l.To {
			return invalid("um tópico não pode se conectar a si mesmo: %q", l.From)
		}
	}
	return nil
}
