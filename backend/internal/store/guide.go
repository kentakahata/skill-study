package store

import (
	"bytes"
	"embed"
	"os"
	"path/filepath"
)

//go:embed guide/*.md
var guideFS embed.FS

// managedMarker marks guide files the app keeps up to date. Removing it from a
// file makes the app leave that file alone.
var managedMarker = []byte("skill-study:gerenciado")

// guideFiles maps embedded guides to their place in the knowledge folder:
// AGENTS.md for any AI tool, CLAUDE.md for Claude Code (it imports AGENTS.md)
// and the "estudar" skill for Claude Code.
var guideFiles = map[string]string{
	"guide/AGENTS.md":        "AGENTS.md",
	"guide/CLAUDE.md":        "CLAUDE.md",
	"guide/skill-estudar.md": filepath.Join(".claude", "skills", "estudar", "SKILL.md"),
}

// InstallGuides writes the AI guides into the knowledge folder. A missing file
// is created; an existing one is updated only while it still has the marker.
func (s *Store) InstallGuides() error {
	for src, dst := range guideFiles {
		want, err := guideFS.ReadFile(src)
		if err != nil {
			return err
		}
		p := filepath.Join(s.root, dst)
		have, err := os.ReadFile(p)
		switch {
		case os.IsNotExist(err):
		case err != nil:
			return err
		case bytes.Equal(have, want) || !bytes.Contains(have, managedMarker):
			continue
		}
		if err := writeAtomic(p, want); err != nil {
			return err
		}
	}
	return nil
}
