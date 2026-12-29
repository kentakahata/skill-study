package store

import (
	"bytes"
	"errors"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// Study files keep their earlier versions as plain Markdown files:
//
//	.history/<workspace>/<topic>/<file>/<date>-<time>-<ms>-<origin>.md
//
// Each version is the text as it was left by a change. Autosaves of the same
// editing session update one version instead of creating dozens.

const (
	OriginInitial  = "inicial" // first version seen
	OriginApp      = "app"     // edited in the app
	OriginExternal = "externa" // edited by an AI tool or another program

	sessionLength = 10 * time.Minute
	maxVersions   = 50
	versionLayout = "20060102-150405.000"
)

var versionPattern = regexp.MustCompile(`^(\d{8}-\d{6}-\d{3})-(inicial|app|externa)$`)

// FileVersion identifies one saved version of a study file.
type FileVersion struct {
	ID     string    `json:"id"`
	Time   time.Time `json:"time"`
	Origin string    `json:"origin"`
}

func (s *Store) historyDir(wsID, topicID, name string) string {
	return filepath.Join(s.root, ".history", wsID, topicID, name)
}

func parseVersion(id string) (FileVersion, bool) {
	m := versionPattern.FindStringSubmatch(id)
	if m == nil {
		return FileVersion{}, false
	}
	stamp := m[1][:15] + "." + m[1][16:]
	t, err := time.ParseInLocation(versionLayout, stamp, time.Local)
	if err != nil {
		return FileVersion{}, false
	}
	return FileVersion{ID: id, Time: t, Origin: m[2]}, true
}

// versions lists the saved versions, oldest first (the names sort by time).
func versions(dir string) ([]FileVersion, error) {
	entries, err := os.ReadDir(dir)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var list []FileVersion
	for _, e := range entries {
		if v, ok := parseVersion(strings.TrimSuffix(e.Name(), ".md")); ok && !e.IsDir() {
			list = append(list, v)
		}
	}
	return list, nil
}

// isBlank reports whether a study file has nothing written besides its title.
func isBlank(data []byte) bool {
	text := bytes.TrimSpace(data)
	return len(text) == 0 || (bytes.HasPrefix(text, []byte("# ")) && !bytes.Contains(text, []byte("\n")))
}

// record adds data to the history of a file. checkpoint forces a version of
// its own, even in the middle of an editing session. The caller holds s.mu.
func (s *Store) record(wsID, topicID, name string, data []byte, origin string, checkpoint bool) error {
	dir := s.historyDir(wsID, topicID, name)
	list, err := versions(dir)
	if err != nil {
		return err
	}
	now := time.Now()
	if len(list) == 0 {
		if isBlank(data) {
			return nil
		}
		if origin == OriginExternal {
			origin = OriginInitial
		}
	} else {
		last := list[len(list)-1]
		p := filepath.Join(dir, last.ID+".md")
		lastData, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		if bytes.Equal(lastData, data) {
			return nil
		}
		// A large removal starts a new version, so the removed text stays recoverable.
		sameSession := origin == OriginApp && last.Origin == OriginApp && !checkpoint &&
			now.Sub(last.Time) < sessionLength && len(data)*2 >= len(lastData)
		if sameSession {
			return writeAtomic(p, data)
		}
		if !now.After(last.Time) {
			now = last.Time.Add(time.Millisecond)
		}
	}
	id := strings.Replace(now.Format(versionLayout), ".", "-", 1) + "-" + origin
	if err := writeAtomic(filepath.Join(dir, id+".md"), data); err != nil {
		return err
	}
	for i := 0; i < len(list)+1-maxVersions; i++ {
		if err := os.Remove(filepath.Join(dir, list[i].ID+".md")); err != nil {
			return err
		}
	}
	return nil
}

// recordOrLog keeps saving the user's work even if the history cannot be written.
func (s *Store) recordOrLog(wsID, topicID, name string, data []byte, origin string, checkpoint bool) {
	if err := s.record(wsID, topicID, name, data, origin, checkpoint); err != nil {
		log.Printf("aviso: histórico de %s/%s/%s não foi gravado: %v", wsID, topicID, name, err)
	}
}

// recordCurrent records the files of a topic as they are on disk now.
func (s *Store) recordCurrent(wsID, topicID string) {
	for _, name := range TopicFileNames {
		if data, err := os.ReadFile(filepath.Join(s.topicDir(wsID, topicID), name+".md")); err == nil {
			s.recordOrLog(wsID, topicID, name, data, OriginExternal, false)
		}
	}
}

// ListVersions returns the history of a study file, newest first.
func (s *Store) ListVersions(wsID, topicID, name string) ([]FileVersion, error) {
	if !isTopicFile(name) {
		return nil, ErrNotFound
	}
	if err := s.checkTopic(wsID, topicID); err != nil {
		return nil, err
	}
	list, err := versions(s.historyDir(wsID, topicID, name))
	if err != nil {
		return nil, err
	}
	out := make([]FileVersion, 0, len(list))
	for i := len(list) - 1; i >= 0; i-- {
		out = append(out, list[i])
	}
	return out, nil
}

// ReadVersion returns the text of one version.
func (s *Store) ReadVersion(wsID, topicID, name, id string) (string, error) {
	if _, ok := parseVersion(id); !ok || !isTopicFile(name) {
		return "", ErrNotFound
	}
	if err := s.checkTopic(wsID, topicID); err != nil {
		return "", err
	}
	data, err := os.ReadFile(filepath.Join(s.historyDir(wsID, topicID, name), id+".md"))
	if errors.Is(err, os.ErrNotExist) {
		return "", ErrNotFound
	}
	return string(data), err
}
