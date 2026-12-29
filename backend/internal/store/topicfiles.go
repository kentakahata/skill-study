package store

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// TopicFileNames are the study files every topic has, without the .md extension.
var TopicFileNames = []string{"content", "notes", "references"}

// TopicFile is one study file plus a version that changes whenever its bytes change.
// An empty version means the file does not exist yet.
type TopicFile struct {
	Text    string `json:"text"`
	Version string `json:"version"`
}

// ConflictError means the file changed on disk (for example, edited by an AI
// tool) since the version the caller based its edit on.
type ConflictError struct {
	Current TopicFile
}

func (e *ConflictError) Error() string {
	return "o arquivo foi alterado fora do app desde que foi aberto"
}

func versionOf(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:8])
}

func isTopicFile(name string) bool {
	for _, n := range TopicFileNames {
		if n == name {
			return true
		}
	}
	return false
}

func (s *Store) topicDir(wsID, topicID string) string {
	return filepath.Join(s.wsDir(wsID), "topics", topicID)
}

// checkTopic makes sure the topic exists in the workspace map.
func (s *Store) checkTopic(wsID, topicID string) error {
	if !ValidID(wsID) || !ValidID(topicID) {
		return ErrNotFound
	}
	m, err := s.readMap(wsID)
	if err != nil {
		return ErrNotFound
	}
	for _, t := range m.Topics {
		if t.ID == topicID {
			return nil
		}
	}
	return ErrNotFound
}

func readTopicFile(p string) (TopicFile, error) {
	data, err := os.ReadFile(p)
	if errors.Is(err, os.ErrNotExist) {
		return TopicFile{}, nil
	}
	if err != nil {
		return TopicFile{}, err
	}
	return TopicFile{Text: string(data), Version: versionOf(data)}, nil
}

// ReadTopicFiles returns content, notes and references of a topic.
func (s *Store) ReadTopicFiles(wsID, topicID string) (map[string]TopicFile, error) {
	if err := s.checkTopic(wsID, topicID); err != nil {
		return nil, err
	}
	files := make(map[string]TopicFile, len(TopicFileNames))
	for _, name := range TopicFileNames {
		f, err := readTopicFile(filepath.Join(s.topicDir(wsID, topicID), name+".md"))
		if err != nil {
			return nil, err
		}
		files[name] = f
	}
	return files, nil
}

// WriteTopicFile saves one study file. Unless force is set, it refuses to
// overwrite a file whose current version differs from baseVersion.
func (s *Store) WriteTopicFile(wsID, topicID, name, text, baseVersion string, force bool) (string, error) {
	return s.writeTopicFile(wsID, topicID, name, text, baseVersion, force, false)
}

// RestoreTopicFile saves the text of an earlier version, as a version of its
// own in the history. It checks baseVersion like WriteTopicFile.
func (s *Store) RestoreTopicFile(wsID, topicID, name, text, baseVersion string) (string, error) {
	return s.writeTopicFile(wsID, topicID, name, text, baseVersion, false, true)
}

func (s *Store) writeTopicFile(wsID, topicID, name, text, baseVersion string, force, checkpoint bool) (string, error) {
	if !isTopicFile(name) {
		return "", ErrNotFound
	}
	if err := s.checkTopic(wsID, topicID); err != nil {
		return "", err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	p := filepath.Join(s.topicDir(wsID, topicID), name+".md")
	current, err := readTopicFile(p)
	if err != nil {
		return "", err
	}
	if !force && current.Version != baseVersion {
		return "", &ConflictError{Current: current}
	}
	// Whatever is about to be replaced stays in the history.
	if current.Version != "" {
		s.recordOrLog(wsID, topicID, name, []byte(current.Text), OriginExternal, false)
	}
	data := []byte(text)
	if err := s.writeFile(p, data); err != nil {
		return "", err
	}
	s.recordOrLog(wsID, topicID, name, data, OriginApp, checkpoint)
	return versionOf(data), nil
}

var imageExts = map[string]bool{".png": true, ".jpg": true, ".jpeg": true, ".gif": true, ".webp": true, ".svg": true}

// ImagePath resolves a slash-separated path inside the knowledge folder to an
// image file on disk, for images referenced by the study files.
func (s *Store) ImagePath(rel string) (string, error) {
	clean := path.Clean("/" + rel)
	if strings.Contains(clean, "\\") || !imageExts[strings.ToLower(path.Ext(clean))] {
		return "", ErrNotFound
	}
	p := filepath.Join(s.root, filepath.FromSlash(clean))
	if !strings.HasPrefix(p, s.root+string(filepath.Separator)) {
		return "", ErrNotFound
	}
	if info, err := os.Stat(p); err != nil || info.IsDir() {
		return "", ErrNotFound
	}
	return p, nil
}
