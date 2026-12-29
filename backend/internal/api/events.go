package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"time"

	"skillstudy/internal/store"
)

// Hub sends file-change events to every open browser tab (Server-Sent Events).
type Hub struct {
	mu   sync.Mutex
	subs map[chan []store.Event]struct{}
}

func NewHub() *Hub { return &Hub{subs: map[chan []store.Event]struct{}{}} }

// Publish delivers events to all listeners; a listener that is not keeping up
// skips this batch (it will refetch on the next one).
func (h *Hub) Publish(events []store.Event) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for ch := range h.subs {
		select {
		case ch <- events:
		default:
		}
	}
}

func (h *Hub) serve(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming indisponível", http.StatusInternalServerError)
		return
	}
	ch := make(chan []store.Event, 16)
	h.mu.Lock()
	h.subs[ch] = struct{}{}
	h.mu.Unlock()
	defer func() {
		h.mu.Lock()
		delete(h.subs, ch)
		h.mu.Unlock()
	}()

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	fmt.Fprint(w, ": conectado\n\n")
	flusher.Flush()

	ping := time.NewTicker(25 * time.Second)
	defer ping.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-ping.C:
			fmt.Fprint(w, ": ping\n\n")
		case events := <-ch:
			data, _ := json.Marshal(events)
			fmt.Fprintf(w, "data: %s\n\n", data)
		}
		flusher.Flush()
	}
}
