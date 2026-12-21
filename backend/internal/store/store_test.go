package store

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func newStore(t *testing.T) *Store {
	t.Helper()
	s, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestSlugify(t *testing.T) {
	cases := map[string]string{
		"Inteligência Artificial": "inteligencia-artificial",
		"  Programação  ":         "programacao",
		"C++ / Embarcados!":       "c-embarcados",
		"???":                     "item",
	}
	for in, want := range cases {
		if got := Slugify(in); got != want {
			t.Errorf("Slugify(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestValidIDRejectsTraversal(t *testing.T) {
	for _, id := range []string{"..", "../x", "a/b", `a\b`, "A", "", "a--b", "-a"} {
		if ValidID(id) {
			t.Errorf("ValidID(%q) = true", id)
		}
	}
}

func TestCreateAndListWorkspaces(t *testing.T) {
	s := newStore(t)
	a, err := s.CreateWorkspace("Programação")
	if err != nil {
		t.Fatal(err)
	}
	b, err := s.CreateWorkspace("Programação")
	if err != nil {
		t.Fatal(err)
	}
	if a.ID != "programacao" || b.ID != "programacao-2" {
		t.Fatalf("ids = %q, %q", a.ID, b.ID)
	}
	list, err := s.ListWorkspaces()
	if err != nil || len(list) != 2 {
		t.Fatalf("list = %v, %v", list, err)
	}
	if _, err := s.CreateWorkspace("   "); err == nil {
		t.Fatal("empty name accepted")
	}
}

func TestSaveMapCreatesFoldersAndKeepsNotes(t *testing.T) {
	s := newStore(t)
	ws, _ := s.CreateWorkspace("IA")
	raw := `{"version":1,"name":"IA","topics":[{"id":"rag","title":"RAG","custom":"x"}],"links":[]}`
	if err := s.SaveMap(ws.ID, []byte(raw)); err != nil {
		t.Fatal(err)
	}
	notes := filepath.Join(s.Root(), "workspaces", ws.ID, "topics", "rag", "notes.md")
	if err := os.WriteFile(notes, []byte("minha anotação"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveMap(ws.ID, []byte(raw)); err != nil {
		t.Fatal(err)
	}
	got, _ := os.ReadFile(notes)
	if string(got) != "minha anotação" {
		t.Fatalf("notes overwritten: %q", got)
	}
	m, _, err := s.GetWorkspace(ws.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(m), `"custom": "x"`) {
		t.Fatalf("unknown field lost: %s", m)
	}
}

func TestValidateMap(t *testing.T) {
	bad := map[string]string{
		"duplicate id":   `{"version":1,"topics":[{"id":"a","title":"A"},{"id":"a","title":"B"}]}`,
		"missing parent": `{"version":1,"topics":[{"id":"a","title":"A","parent":"x"}]}`,
		"cycle":          `{"version":1,"topics":[{"id":"a","title":"A","parent":"b"},{"id":"b","title":"B","parent":"a"}]}`,
		"bad link":       `{"version":1,"topics":[{"id":"a","title":"A"}],"links":[{"from":"a","to":"z"}]}`,
		"self link":      `{"version":1,"topics":[{"id":"a","title":"A"}],"links":[{"from":"a","to":"a"}]}`,
		"bad id":         `{"version":1,"topics":[{"id":"../a","title":"A"}]}`,
		"empty title":    `{"version":1,"topics":[{"id":"a","title":" "}]}`,
	}
	for name, raw := range bad {
		var m Map
		if err := json.Unmarshal([]byte(raw), &m); err != nil {
			t.Fatal(err)
		}
		var ve *ValidationError
		if err := ValidateMap(&m); !errors.As(err, &ve) {
			t.Errorf("%s: err = %v", name, err)
		}
	}
	good := `{"version":1,"topics":[{"id":"a","title":"A"},{"id":"b","title":"B","parent":"a"}],
		"links":[{"from":"b","to":"a"},{"from":"a","to":"programacao:apis"}]}`
	var m Map
	json.Unmarshal([]byte(good), &m)
	if err := ValidateMap(&m); err != nil {
		t.Errorf("valid map rejected: %v", err)
	}
}

func TestSaveLayoutAndDefault(t *testing.T) {
	s := newStore(t)
	ws, _ := s.CreateWorkspace("IA")
	_, l, err := s.GetWorkspace(ws.ID)
	if err != nil || !strings.Contains(string(l), `"auto"`) {
		t.Fatalf("default layout = %s, %v", l, err)
	}
	if err := s.SaveLayout(ws.ID, []byte(`{"mode":"sideways"}`)); err == nil {
		t.Fatal("unknown mode accepted")
	}
	if err := s.SaveLayout(ws.ID, []byte(`{"mode":"free","positions":{"a":{"x":1,"y":2}},"collapsed":[]}`)); err != nil {
		t.Fatal(err)
	}
}

func TestTrashTopicMovesFolder(t *testing.T) {
	s := newStore(t)
	ws, _ := s.CreateWorkspace("IA")
	s.SaveMap(ws.ID, []byte(`{"version":1,"name":"IA","topics":[{"id":"rag","title":"RAG"}],"links":[]}`))
	if err := s.TrashTopic(ws.ID, "rag"); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(s.Root(), "workspaces", ws.ID, "topics", "rag")); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("topic folder still in place")
	}
	trashed, _ := os.ReadDir(filepath.Join(s.Root(), ".trash", ws.ID))
	if len(trashed) != 1 || !strings.HasPrefix(trashed[0].Name(), "rag-") {
		t.Fatalf("trash = %v", trashed)
	}
}

func TestUnknownWorkspace(t *testing.T) {
	s := newStore(t)
	if _, _, err := s.GetWorkspace("nada"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v", err)
	}
	if err := s.SaveMap("nada", []byte(`{"version":1,"topics":[]}`)); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v", err)
	}
}
