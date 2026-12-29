package store

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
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

func TestWatchReportsOnlyExternalChanges(t *testing.T) {
	s, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	info, _ := s.CreateWorkspace("Física")
	if err := s.SaveMap(info.ID, []byte(`{"version":1,"name":"Física","topics":[{"id":"ondas","title":"Ondas"}],"links":[]}`)); err != nil {
		t.Fatal(err)
	}
	got := make(chan []Event, 10)
	stop := make(chan struct{})
	defer close(stop)
	go s.Watch(stop, 20*time.Millisecond, func(e []Event) { got <- e })
	time.Sleep(60 * time.Millisecond)

	// A save made through the app is not reported.
	if _, err := s.WriteTopicFile(info.ID, "ondas", "content", "# Ondas\nfeito no app\n", "", true); err != nil {
		t.Fatal(err)
	}
	select {
	case e := <-got:
		t.Fatalf("evento inesperado para gravação do próprio app: %+v", e)
	case <-time.After(150 * time.Millisecond):
	}

	// An external edit is.
	p := filepath.Join(s.Root(), "workspaces", info.ID, "topics", "ondas", "content.md")
	if err := os.WriteFile(p, []byte("# Ondas\nescrito pela IA\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	select {
	case e := <-got:
		want := Event{Type: "file", Workspace: info.ID, Topic: "ondas", File: "content"}
		if len(e) != 1 || e[0] != want {
			t.Fatalf("eventos = %+v, quero %+v", e, want)
		}
	case <-time.After(time.Second):
		t.Fatal("alteração externa não detectada")
	}

	// A topic added to map.json by an AI tool gets its folder.
	mapPath := filepath.Join(s.Root(), "workspaces", info.ID, "map.json")
	external := `{"version":1,"name":"Física","topics":[{"id":"ondas","title":"Ondas"},{"id":"som","title":"Som","parent":"ondas","suggested":true}],"links":[]}`
	if err := os.WriteFile(mapPath, []byte(external), 0o644); err != nil {
		t.Fatal(err)
	}
	select {
	case e := <-got:
		if e[0].Type != "map" {
			t.Fatalf("eventos = %+v", e)
		}
	case <-time.After(time.Second):
		t.Fatal("alteração do mapa não detectada")
	}
	if _, err := os.Stat(filepath.Join(s.Root(), "workspaces", info.ID, "topics", "som", "notes.md")); err != nil {
		t.Fatalf("pasta do novo tópico não criada: %v", err)
	}
	// Files the watcher created itself are not reported.
	select {
	case e := <-got:
		t.Fatalf("evento inesperado: %+v", e)
	case <-time.After(150 * time.Millisecond):
	}
}

func TestInstallGuidesRespectsCustomizedFiles(t *testing.T) {
	s := newStore(t)
	if err := s.InstallGuides(); err != nil {
		t.Fatal(err)
	}
	skill := filepath.Join(s.Root(), ".claude", "skills", "estudar", "SKILL.md")
	if data, err := os.ReadFile(skill); err != nil || !strings.HasPrefix(string(data), "---\nname: estudar") {
		t.Fatalf("skill não instalada corretamente: %v", err)
	}
	// A guide the user customized (marker removed) is never overwritten.
	agents := filepath.Join(s.Root(), "AGENTS.md")
	os.WriteFile(agents, []byte("minhas regras\n"), 0o644)
	// A managed guide that is outdated is updated.
	claude := filepath.Join(s.Root(), "CLAUDE.md")
	os.WriteFile(claude, []byte("<!-- skill-study:gerenciado -->\nantigo\n"), 0o644)
	if err := s.InstallGuides(); err != nil {
		t.Fatal(err)
	}
	if data, _ := os.ReadFile(agents); string(data) != "minhas regras\n" {
		t.Fatal("guia personalizado foi sobrescrito")
	}
	if data, _ := os.ReadFile(claude); !strings.Contains(string(data), "@AGENTS.md") {
		t.Fatal("guia gerenciado não foi atualizado")
	}
}
