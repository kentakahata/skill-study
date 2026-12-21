// Package api exposes the knowledge store over a small JSON HTTP API.
package api

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"

	"skillstudy/internal/store"
)

const maxBody = 5 << 20 // 5 MiB

type API struct {
	store *store.Store
}

// Handler returns the routes of the API. Changes made outside the app are
// streamed from hub at /api/events.
func Handler(s *store.Store, hub *Hub) http.Handler {
	a := &API{store: s}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("GET /api/config", a.config)
	mux.HandleFunc("GET /api/events", hub.serve)
	mux.HandleFunc("GET /api/workspaces", a.listWorkspaces)
	mux.HandleFunc("POST /api/workspaces", a.createWorkspace)
	mux.HandleFunc("GET /api/workspaces/{ws}", a.getWorkspace)
	mux.HandleFunc("PUT /api/workspaces/{ws}/map", a.saveMap)
	mux.HandleFunc("PUT /api/workspaces/{ws}/layout", a.saveLayout)
	mux.HandleFunc("POST /api/workspaces/{ws}/topics/{topic}/trash", a.trashTopic)
	mux.HandleFunc("GET /api/workspaces/{ws}/topics/{topic}/files", a.getTopicFiles)
	mux.HandleFunc("PUT /api/workspaces/{ws}/topics/{topic}/files/{name}", a.saveTopicFile)
	mux.HandleFunc("GET /api/images/{path...}", a.image)
	return mux
}

func (a *API) getTopicFiles(w http.ResponseWriter, r *http.Request) {
	files, err := a.store.ReadTopicFiles(r.PathValue("ws"), r.PathValue("topic"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, files)
}

func (a *API) saveTopicFile(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Text        string `json:"text"`
		BaseVersion string `json:"baseVersion"`
		Force       bool   `json:"force"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, maxBody)).Decode(&req); err != nil {
		writeError(w, &store.ValidationError{Msg: "corpo inválido"})
		return
	}
	version, err := a.store.WriteTopicFile(r.PathValue("ws"), r.PathValue("topic"), r.PathValue("name"), req.Text, req.BaseVersion, req.Force)
	var conflict *store.ConflictError
	if errors.As(err, &conflict) {
		writeJSON(w, http.StatusConflict, map[string]any{"error": err.Error(), "current": conflict.Current})
		return
	}
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"version": version})
}

func (a *API) image(w http.ResponseWriter, r *http.Request) {
	p, err := a.store.ImagePath(r.PathValue("path"))
	if err != nil {
		writeError(w, err)
		return
	}
	// SVGs opened directly must not run scripts.
	w.Header().Set("Content-Security-Policy", "sandbox")
	http.ServeFile(w, r, p)
}

func (a *API) config(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"dataDir": a.store.Root()})
}

func (a *API) listWorkspaces(w http.ResponseWriter, r *http.Request) {
	list, err := a.store.ListWorkspaces()
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, list)
}

func (a *API) createWorkspace(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, maxBody)).Decode(&req); err != nil {
		writeError(w, &store.ValidationError{Msg: "corpo inválido"})
		return
	}
	info, err := a.store.CreateWorkspace(req.Name)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, info)
}

func (a *API) getWorkspace(w http.ResponseWriter, r *http.Request) {
	m, l, err := a.store.GetWorkspace(r.PathValue("ws"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]json.RawMessage{"map": m, "layout": l})
}

func (a *API) saveMap(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(io.LimitReader(r.Body, maxBody))
	if err == nil {
		err = a.store.SaveMap(r.PathValue("ws"), body)
	}
	if err != nil {
		writeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *API) saveLayout(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(io.LimitReader(r.Body, maxBody))
	if err == nil {
		err = a.store.SaveLayout(r.PathValue("ws"), body)
	}
	if err != nil {
		writeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *API) trashTopic(w http.ResponseWriter, r *http.Request) {
	if err := a.store.TrashTopic(r.PathValue("ws"), r.PathValue("topic")); err != nil {
		writeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Printf("erro ao responder: %v", err)
	}
}

func writeError(w http.ResponseWriter, err error) {
	status := http.StatusInternalServerError
	var ve *store.ValidationError
	switch {
	case errors.As(err, &ve):
		status = http.StatusBadRequest
	case errors.Is(err, store.ErrNotFound):
		status = http.StatusNotFound
	default:
		log.Printf("erro: %v", err)
	}
	writeJSON(w, status, map[string]string{"error": err.Error()})
}
