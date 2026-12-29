package store

import (
	"os"
	"path/filepath"
	"strings"
	"time"
)

// Event tells the app that a file changed outside of it (for example, an AI
// tool edited the knowledge folder). Changes made through the store itself
// are not reported.
type Event struct {
	// Type is "workspaces" (list or names may have changed), "map", "layout" or "file".
	Type      string `json:"type"`
	Workspace string `json:"workspace,omitempty"`
	Topic     string `json:"topic,omitempty"`
	File      string `json:"file,omitempty"` // content, notes or references
}

type stamp struct {
	mod  time.Time
	size int64
}

// Watch polls the knowledge folder every interval and calls emit with the
// external changes found, until stop is closed. Polling keeps the app free of
// platform-specific dependencies and is cheap for a folder of text files.
func (s *Store) Watch(stop <-chan struct{}, interval time.Duration, emit func([]Event)) {
	prev := s.scan()
	t := time.NewTicker(interval)
	defer t.Stop()
	for {
		select {
		case <-stop:
			return
		case <-t.C:
		}
		cur := s.scan()
		var events []Event
		seen := map[Event]bool{}
		add := func(e Event) {
			if !seen[e] {
				seen[e] = true
				events = append(events, e)
			}
		}
		for p, st := range cur {
			if old, ok := prev[p]; ok && old == st {
				continue
			}
			if data, err := os.ReadFile(p); err == nil && s.isOwnWrite(p, data) {
				continue
			}
			s.eventsFor(p, add)
		}
		for p := range prev {
			if _, ok := cur[p]; !ok {
				s.eventsFor(p, add)
			}
		}
		prev = cur
		if len(events) > 0 {
			emit(events)
		}
	}
}

// eventsFor maps a changed path to the events the app needs.
func (s *Store) eventsFor(p string, add func(Event)) {
	rel, err := filepath.Rel(s.workspacesDir(), p)
	if err != nil {
		return
	}
	parts := strings.Split(filepath.ToSlash(rel), "/")
	ws := parts[0]
	switch {
	case len(parts) == 2 && parts[1] == "map.json":
		// Topics added by hand or by an AI tool get their folder and files.
		if m, err := s.readMap(ws); err == nil && ValidateMap(m) == nil {
			s.mu.Lock()
			_ = s.ensureTopicDirs(ws, m.Topics)
			s.mu.Unlock()
		}
		add(Event{Type: "map", Workspace: ws})
		add(Event{Type: "workspaces"})
	case len(parts) == 2 && parts[1] == "layout.json":
		add(Event{Type: "layout", Workspace: ws})
	case len(parts) == 4 && parts[1] == "topics":
		if ValidID(ws) && ValidID(parts[2]) {
			s.mu.Lock()
			s.recordCurrent(ws, parts[2])
			s.mu.Unlock()
		}
		add(Event{Type: "file", Workspace: ws, Topic: parts[2], File: strings.TrimSuffix(parts[3], ".md")})
	}
}

// scan lists the files the app shows, with their modification time and size.
func (s *Store) scan() map[string]stamp {
	out := map[string]stamp{}
	put := func(p string) {
		if info, err := os.Stat(p); err == nil && !info.IsDir() {
			out[p] = stamp{info.ModTime(), info.Size()}
		}
	}
	wss, _ := os.ReadDir(s.workspacesDir())
	for _, w := range wss {
		if !w.IsDir() || !ValidID(w.Name()) {
			continue
		}
		dir := s.wsDir(w.Name())
		put(filepath.Join(dir, "map.json"))
		put(filepath.Join(dir, "layout.json"))
		topics, _ := os.ReadDir(filepath.Join(dir, "topics"))
		for _, t := range topics {
			if !t.IsDir() || !ValidID(t.Name()) {
				continue
			}
			for _, name := range TopicFileNames {
				put(filepath.Join(dir, "topics", t.Name(), name+".md"))
			}
		}
	}
	return out
}

// rememberWrite records what the store itself wrote, so the watcher can tell
// the app's own saves apart from external edits.
func (s *Store) rememberWrite(p string, data []byte) {
	s.ownMu.Lock()
	s.own[p] = versionOf(data)
	s.ownMu.Unlock()
}

func (s *Store) isOwnWrite(p string, data []byte) bool {
	s.ownMu.Lock()
	defer s.ownMu.Unlock()
	return s.own[p] == versionOf(data)
}

// writeFile writes atomically and remembers the write.
func (s *Store) writeFile(p string, data []byte) error {
	if err := writeAtomic(p, data); err != nil {
		return err
	}
	s.rememberWrite(p, data)
	return nil
}

// writeJSON pretty-prints raw JSON and writes it.
func (s *Store) writeJSON(p string, raw []byte) error {
	data, err := formatJSON(raw)
	if err != nil {
		return err
	}
	return s.writeFile(p, data)
}

// createIfMissing creates a file only if it does not exist (never overwrites).
func (s *Store) createIfMissing(p, content string) error {
	created, err := createIfMissing(p, content)
	if created {
		s.rememberWrite(p, []byte(content))
	}
	return err
}
