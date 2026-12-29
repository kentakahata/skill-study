package store

import (
	"os"
	"path/filepath"
	"sort"
	"strings"
	"unicode"
)

const maxHits = 60

// Hit is one place where a search was found. Topic is empty when the
// workspace name itself matched; File is empty when the topic title matched.
type Hit struct {
	Workspace     string `json:"workspace"`
	WorkspaceName string `json:"workspaceName"`
	Topic         string `json:"topic,omitempty"`
	Title         string `json:"title,omitempty"`
	File          string `json:"file,omitempty"`
	Snippet       string `json:"snippet,omitempty"`

	score int
}

// fold lowercases and removes accents, keeping one output rune per input rune.
func fold(s string) []rune {
	out := []rune(s)
	for i, r := range out {
		r = unicode.ToLower(r)
		if plain, ok := accentFold[r]; ok {
			r = plain
		}
		out[i] = r
	}
	return out
}

func indexRunes(text, word []rune) int {
	for i := 0; i+len(word) <= len(text); i++ {
		j := 0
		for j < len(word) && text[i+j] == word[j] {
			j++
		}
		if j == len(word) {
			return i
		}
	}
	return -1
}

// Search looks for every word of query in workspace names, topic titles and
// study files, ignoring case and accents.
func (s *Store) Search(query string) ([]Hit, error) {
	hits := []Hit{}
	var words [][]rune
	for _, w := range strings.Fields(query) {
		words = append(words, fold(w))
	}
	if len(words) == 0 {
		return hits, nil
	}
	list, err := s.ListWorkspaces()
	if err != nil {
		return nil, err
	}
	for _, ws := range list {
		if all, _ := match(words, fold(ws.Name), nil); all {
			hits = append(hits, Hit{Workspace: ws.ID, WorkspaceName: ws.Name, score: 200})
		}
		m, err := s.readMap(ws.ID)
		if err != nil || ValidateMap(m) != nil {
			continue
		}
		for _, t := range m.Topics {
			title := fold(t.Title)
			base := Hit{Workspace: ws.ID, WorkspaceName: ws.Name, Topic: t.ID, Title: t.Title}
			if all, first := match(words, title, nil); all {
				h := base
				h.score = 100
				if first == 0 {
					h.score = 150 // titles starting with the search come first
				}
				if len(title) == len(words[0]) {
					h.score = 300
				}
				hits = append(hits, h)
			}
			for i, name := range TopicFileNames {
				data, err := os.ReadFile(filepath.Join(s.topicDir(ws.ID, t.ID), name+".md"))
				if err != nil {
					continue
				}
				text := strings.TrimPrefix(string(data), "# "+t.Title)
				folded := fold(text)
				// Words may be split between the title and the text ("rag citação").
				all, first := match(words, folded, title)
				if !all || first < 0 {
					continue
				}
				h := base
				h.File = name
				h.Snippet = snippet([]rune(text), first)
				h.score = 50 - i
				hits = append(hits, h)
			}
		}
	}
	sort.SliceStable(hits, func(i, j int) bool { return hits[i].score > hits[j].score })
	if len(hits) > maxHits {
		hits = hits[:maxHits]
	}
	return hits, nil
}

// match reports whether every word is in text or in extra, and the position of
// the earliest one found in text (-1 if none).
func match(words [][]rune, text, extra []rune) (all bool, first int) {
	first = -1
	for _, w := range words {
		i := indexRunes(text, w)
		if i < 0 {
			if indexRunes(extra, w) < 0 {
				return false, -1
			}
			continue
		}
		if first < 0 || i < first {
			first = i
		}
	}
	return true, first
}

var markdownNoise = strings.NewReplacer("**", "", "`", "", "#", "", "|", " ", "---", "")

// snippet returns the text around position at, on a single line.
func snippet(text []rune, at int) string {
	start, end := max(0, at-40), min(len(text), at+120)
	for start > 0 && start < at && !unicode.IsSpace(text[start-1]) {
		start++ // do not start in the middle of a word
	}
	out := strings.Join(strings.Fields(markdownNoise.Replace(string(text[start:end]))), " ")
	if start > 0 {
		out = "…" + out
	}
	if end < len(text) {
		out += "…"
	}
	return out
}

// TopicSummary tells which study files of a topic have something written.
type TopicSummary struct {
	Content    bool `json:"content"`
	Notes      bool `json:"notes"`
	References bool `json:"references"`
}

// Summary returns what is written in each topic of a workspace, for the map filters.
func (s *Store) Summary(wsID string) (map[string]TopicSummary, error) {
	if !ValidID(wsID) {
		return nil, ErrNotFound
	}
	m, err := s.readMap(wsID)
	if err != nil {
		return nil, ErrNotFound
	}
	out := make(map[string]TopicSummary, len(m.Topics))
	for _, t := range m.Topics {
		if !ValidID(t.ID) {
			continue
		}
		written := func(name string) bool {
			data, err := os.ReadFile(filepath.Join(s.topicDir(wsID, t.ID), name+".md"))
			return err == nil && !isBlank(data)
		}
		out[t.ID] = TopicSummary{Content: written("content"), Notes: written("notes"), References: written("references")}
	}
	return out, nil
}
