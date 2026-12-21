package store

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func storeWithTopic(t *testing.T) (*Store, string) {
	t.Helper()
	s := newStore(t)
	ws, _ := s.CreateWorkspace("IA")
	if err := s.SaveMap(ws.ID, []byte(`{"version":1,"name":"IA","topics":[{"id":"rag","title":"RAG"}],"links":[]}`)); err != nil {
		t.Fatal(err)
	}
	return s, ws.ID
}

func TestReadAndWriteTopicFiles(t *testing.T) {
	s, ws := storeWithTopic(t)
	files, err := s.ReadTopicFiles(ws, "rag")
	if err != nil {
		t.Fatal(err)
	}
	if files["content"].Text != "# RAG\n" || files["notes"].Version == "" {
		t.Fatalf("files = %+v", files)
	}
	v, err := s.WriteTopicFile(ws, "rag", "notes", "minha nota", files["notes"].Version, false)
	if err != nil || v == files["notes"].Version {
		t.Fatalf("write: %q, %v", v, err)
	}
	again, _ := s.ReadTopicFiles(ws, "rag")
	if again["notes"].Text != "minha nota" || again["notes"].Version != v {
		t.Fatalf("after write = %+v", again["notes"])
	}
}

func TestWriteTopicFileDetectsExternalChange(t *testing.T) {
	s, ws := storeWithTopic(t)
	files, _ := s.ReadTopicFiles(ws, "rag")
	// Another tool edits the notes while the app has them open.
	p := filepath.Join(s.Root(), "workspaces", ws, "topics", "rag", "notes.md")
	os.WriteFile(p, []byte("escrito pela IA"), 0o644)

	_, err := s.WriteTopicFile(ws, "rag", "notes", "versão do app", files["notes"].Version, false)
	var conflict *ConflictError
	if !errors.As(err, &conflict) || conflict.Current.Text != "escrito pela IA" {
		t.Fatalf("err = %v", err)
	}
	if got, _ := os.ReadFile(p); string(got) != "escrito pela IA" {
		t.Fatalf("external change overwritten: %q", got)
	}
	if _, err := s.WriteTopicFile(ws, "rag", "notes", "versão do app", "", true); err != nil {
		t.Fatalf("forced write: %v", err)
	}
}

func TestTopicFilesRejectUnknown(t *testing.T) {
	s, ws := storeWithTopic(t)
	if _, err := s.ReadTopicFiles(ws, "nada"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown topic: %v", err)
	}
	if _, err := s.WriteTopicFile(ws, "rag", "../map", "x", "", true); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown file: %v", err)
	}
}

func TestImagePath(t *testing.T) {
	s := newStore(t)
	os.MkdirAll(filepath.Join(s.Root(), "assets"), 0o755)
	os.WriteFile(filepath.Join(s.Root(), "assets", "a.png"), []byte("png"), 0o644)
	if _, err := s.ImagePath("assets/a.png"); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"../a.png", "assets/../../a.png", "config.json", "assets/none.png"} {
		if p, err := s.ImagePath(bad); err == nil {
			t.Errorf("ImagePath(%q) = %q", bad, p)
		}
	}
}
