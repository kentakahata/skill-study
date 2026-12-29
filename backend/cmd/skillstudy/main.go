// Command skillstudy runs the local Skill Study server.
package main

import (
	"encoding/json"
	"flag"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"time"

	"skillstudy/internal/api"
	"skillstudy/internal/store"
)

// desktop is set at build time (-X main.desktop=1) in the executable made by
// windows/criar-atalho.ps1: a double click on it opens the app by itself.
var desktop string

func main() {
	defaultLog := ""
	if desktop != "" {
		// Paths are relative to bin/, no matter where it was started from.
		if exe, err := os.Executable(); err == nil {
			_ = os.Chdir(filepath.Dir(exe))
		}
		defaultLog = "skillstudy.log"
	}
	addr := flag.String("addr", "127.0.0.1:5174", "endereço do servidor (apenas local)")
	data := flag.String("data", "../knowledge", "pasta de conhecimento")
	static := flag.String("static", "../frontend/dist", "pasta do frontend compilado (opcional)")
	open := flag.Bool("open", desktop != "", "abrir no navegador; se o app já estiver aberto, só mostra a página")
	logFile := flag.String("log", defaultLog, "gravar as mensagens neste arquivo (o executável do atalho não tem janela)")
	flag.Parse()

	url := "http://" + *addr
	if _, port, err := net.SplitHostPort(*addr); err == nil {
		url = "http://localhost:" + port
	}
	if *open && alreadyRunning(*addr) {
		openBrowser(url)
		return
	}
	// Only now: a second launch must not erase the log of the running app.
	if *logFile != "" {
		if f, err := os.Create(*logFile); err == nil {
			log.SetOutput(f)
		}
	}

	// Taking the port first guarantees a single instance over the same folder.
	listener, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatalf("não foi possível usar o endereço %s: %v", *addr, err)
	}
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

	shutdown := func() {
		log.Print("encerrado pelo usuário")
		// Let the response and any last save finish.
		time.AfterFunc(500*time.Millisecond, func() { os.Exit(0) })
	}
	mux := http.NewServeMux()
	mux.Handle("/api/", api.Handler(s, hub, shutdown))
	if info, err := os.Stat(*static); err == nil && info.IsDir() {
		mux.Handle("/", spa(*static))
		log.Printf("servindo o frontend de %s", *static)
	}

	log.Printf("Skill Study em %s  (dados: %s)", url, s.Root())
	if *open {
		openBrowser(url)
	}
	log.Fatal(http.Serve(listener, mux))
}

// alreadyRunning reports whether Skill Study answers at addr.
func alreadyRunning(addr string) bool {
	client := http.Client{Timeout: 2 * time.Second}
	res, err := client.Get("http://" + addr + "/api/health")
	if err != nil {
		return false
	}
	defer res.Body.Close()
	var body struct {
		App string `json:"app"`
	}
	return json.NewDecoder(io.LimitReader(res.Body, 1024)).Decode(&body) == nil && body.App == api.AppName
}

func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	if err := cmd.Start(); err != nil {
		log.Printf("abra %s no navegador (%v)", url, err)
	}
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
