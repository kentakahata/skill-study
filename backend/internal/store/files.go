package store

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

var accentFold = map[rune]rune{}

func init() {
	groups := map[rune]string{
		'a': "áàâãäå", 'e': "éèêë", 'i': "íìîï", 'o': "óòôõö",
		'u': "úùûü", 'c': "ç", 'n': "ñ", 'y': "ýÿ",
	}
	for plain, accented := range groups {
		for _, r := range accented {
			accentFold[r] = plain
		}
	}
}

// idPattern restricts IDs to lowercase ASCII words separated by hyphens.
// It also guarantees that an ID can never escape its parent folder.
var idPattern = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

// ValidID reports whether id can be used as a workspace or topic ID.
func ValidID(id string) bool {
	return len(id) <= 80 && idPattern.MatchString(id)
}

// Slugify turns a title into an ID candidate: "Inteligência Artificial" -> "inteligencia-artificial".
func Slugify(title string) string {
	var b strings.Builder
	lastHyphen := true
	for _, r := range strings.ToLower(title) {
		if plain, ok := accentFold[r]; ok {
			r = plain
		}
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9':
			b.WriteRune(r)
			lastHyphen = false
		default:
			if !lastHyphen {
				b.WriteByte('-')
				lastHyphen = true
			}
		}
	}
	s := strings.TrimSuffix(b.String(), "-")
	if len(s) > 60 {
		s = strings.TrimSuffix(s[:60], "-")
	}
	if s == "" {
		s = "item"
	}
	return s
}

// writeAtomic writes data to a temporary file and renames it over path,
// so readers (the app or an AI tool) never see a half-written file.
func writeAtomic(path string, data []byte) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".tmp-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		os.Remove(tmpName)
		return err
	}
	if err := tmp.Close(); err != nil {
		os.Remove(tmpName)
		return err
	}
	if err = renameRetry(tmpName, path); err != nil {
		os.Remove(tmpName)
	}
	return err
}

// renameRetry renames, insisting for a moment: on Windows it fails while
// another program briefly holds the file open.
func renameRetry(from, to string) error {
	for attempt := 0; ; attempt++ {
		err := os.Rename(from, to)
		if err == nil || attempt == 5 {
			return err
		}
		time.Sleep(time.Duration(20*(attempt+1)) * time.Millisecond)
	}
}

// formatJSON pretty-prints raw JSON, keeping every field as received.
func formatJSON(raw []byte) ([]byte, error) {
	var buf bytes.Buffer
	if err := json.Indent(&buf, raw, "", "  "); err != nil {
		return nil, fmt.Errorf("JSON inválido: %w", err)
	}
	buf.WriteByte('\n')
	return buf.Bytes(), nil
}

// createIfMissing creates a file with content only if it does not exist yet.
// Existing files (personal notes in particular) are never overwritten.
func createIfMissing(path, content string) (created bool, err error) {
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if errors.Is(err, os.ErrExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	_, err = f.WriteString(content)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	return true, err
}
