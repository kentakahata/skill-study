package api

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"skillstudy/internal/store"
)

func (a *API) search(w http.ResponseWriter, r *http.Request) {
	hits, err := a.store.Search(r.URL.Query().Get("q"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, hits)
}

func (a *API) summary(w http.ResponseWriter, r *http.Request) {
	sum, err := a.store.Summary(r.PathValue("ws"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, sum)
}

func (a *API) listVersions(w http.ResponseWriter, r *http.Request) {
	list, err := a.store.ListVersions(r.PathValue("ws"), r.PathValue("topic"), r.PathValue("name"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, list)
}

func (a *API) readVersion(w http.ResponseWriter, r *http.Request) {
	text, err := a.store.ReadVersion(r.PathValue("ws"), r.PathValue("topic"), r.PathValue("name"), r.PathValue("id"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"text": text})
}

func (a *API) export(w http.ResponseWriter, r *http.Request) {
	ws := r.URL.Query().Get("workspace")
	var buf bytes.Buffer // built in memory so an error is not a truncated download
	if err := a.store.Export(&buf, ws); err != nil {
		writeError(w, err)
		return
	}
	name := "skill-study-backup"
	if ws != "" {
		name = ws // a valid ID: only lowercase ASCII letters, digits and hyphens
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s-%s.zip"`, name, time.Now().Format("2006-01-02")))
	_, _ = w.Write(buf.Bytes())
}

func (a *API) importZip(w http.ResponseWriter, r *http.Request) {
	// This type cannot be sent by a form of another site without permission.
	if r.Header.Get("Content-Type") != "application/zip" {
		writeError(w, &store.ValidationError{Msg: "envie um arquivo .zip"})
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, store.MaxImport))
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) {
		writeError(w, &store.ValidationError{Msg: "o arquivo passa do limite de 200 MB"})
		return
	}
	if err != nil {
		writeError(w, err)
		return
	}
	added, err := a.store.Import(data)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, added)
}

func (a *API) quit(w http.ResponseWriter, r *http.Request) {
	// The custom header keeps other sites from closing the app.
	if r.Header.Get("X-Skill-Study") == "" {
		writeError(w, &store.ValidationError{Msg: "pedido inválido"})
		return
	}
	w.WriteHeader(http.StatusNoContent)
	a.shutdown()
}
