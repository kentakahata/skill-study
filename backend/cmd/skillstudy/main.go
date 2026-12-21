// Command skillstudy runs the local Skill Study server.
package main

import (
	"flag"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"skillstudy/internal/api"
	"skillstudy/internal/store"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:5174", "endereço do servidor (apenas local)")
	data := flag.String("data", "../knowledge", "pasta de conhecimento")
	static := flag.String("static", "../frontend/dist", "pasta do frontend compilado (opcional)")
	flag.Parse()

	s, err := store.New(*data)
	if err != nil {
		log.Fatalf("não foi possível abrir a pasta de conhecimento: %v", err)
	}
	if err := s.EnsureAll(); err != nil {
		log.Fatalf("erro ao preparar os tópicos: %v", err)
	}
	if err := s.InstallGuides(); err != nil {
		log.Printf("aviso: não foi possível instalar os guias para IA: %v", err)
	}

	// Reflect edits made by AI tools or by hand while the app is open.
	hub := api.NewHub()
	go s.Watch(nil, time.Second, hub.Publish)

	mux := http.NewServeMux()
	mux.Handle("/api/", api.Handler(s, hub))
	if info, err := os.Stat(*static); err == nil && info.IsDir() {
		mux.Handle("/", spa(*static))
		log.Printf("servindo o frontend de %s", *static)
	}

	log.Printf("Skill Study em http://%s  (dados: %s)", *addr, s.Root())
	log.Fatal(http.ListenAndServe(*addr, mux))
}

// spa serves the built frontend, falling back to index.html.
func spa(dir string) http.Handler {
	fs := http.FileServer(http.Dir(dir))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, err := os.Stat(filepath.Join(dir, filepath.FromSlash(r.URL.Path))); err != nil {
			http.ServeFile(w, r, filepath.Join(dir, "index.html"))
			return
		}
		fs.ServeHTTP(w, r)
	})
}
