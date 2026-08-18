// 稿纸 —— 一个单进程的 Markdown 编辑器后端。
//
// 只做两件事：把内嵌的前端资源发出去，以及读写一个 .md 文件。
// 不碰图片——正文里的图片全是外部链接，浏览器直接去取。
package main

import (
	"embed"
	"errors"
	"flag"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

//go:embed all:web/static
var staticFS embed.FS

const maxDocBytes = 8 << 20 // 单篇文稿上限 8MB

type server struct {
	dataDir string
	docPath string
}

func main() {
	addr := flag.String("addr", "127.0.0.1:10384", "监听地址")
	dataDir := flag.String("data", "./data", "数据目录，存放文稿和图片")
	flag.Parse()

	s := &server{
		dataDir: *dataDir,
		docPath: filepath.Join(*dataDir, "document.md"),
	}
	if err := os.MkdirAll(*dataDir, 0o755); err != nil {
		log.Fatalf("创建数据目录失败：%v", err)
	}

	sub, err := fs.Sub(staticFS, "web/static")
	if err != nil {
		log.Fatalf("读取内嵌资源失败：%v", err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/api/doc", s.handleDoc)
	mux.Handle("/", http.FileServer(http.FS(sub)))

	srv := &http.Server{
		Addr:              *addr,
		Handler:           logging(mux),
		ReadHeaderTimeout: 10 * time.Second,
		WriteTimeout:      60 * time.Second,
	}

	log.Printf("稿纸已启动 → http://%s   数据目录：%s", *addr, mustAbs(*dataDir))
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}

// ---------------------------------------------------------------- 文稿

func (s *server) handleDoc(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		b, err := os.ReadFile(s.docPath)
		if err != nil {
			if os.IsNotExist(err) {
				w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
				w.WriteHeader(http.StatusOK) // 还没有文稿，返回空内容
				return
			}
			http.Error(w, "读取文稿失败", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Write(b)

	// PUT 是正常保存；POST 是页面关闭时 sendBeacon 发来的，只能用 POST
	case http.MethodPut, http.MethodPost:
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxDocBytes))
		if err != nil {
			http.Error(w, "文稿过大或读取失败", http.StatusRequestEntityTooLarge)
			return
		}
		if err := writeAtomic(s.docPath, body); err != nil {
			log.Printf("保存失败：%v", err)
			http.Error(w, "保存失败", http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)

	default:
		w.Header().Set("Allow", "GET, PUT, POST")
		http.Error(w, "不支持的方法", http.StatusMethodNotAllowed)
	}
}

// 先写临时文件再改名，避免保存到一半断电留下半截文稿
func writeAtomic(path string, data []byte) error {
	dir := filepath.Dir(path)
	tmp, err := os.CreateTemp(dir, ".tmp-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName) // 成功改名后这行是空操作

	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Chmod(tmpName, 0o644); err != nil {
		return err
	}
	return os.Rename(tmpName, path)
}

// ---------------------------------------------------------------- 杂项

func logging(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		h.ServeHTTP(w, r)
		log.Printf("%s %s %v", r.Method, r.URL.Path, time.Since(start).Round(time.Millisecond))
	})
}

func mustAbs(p string) string {
	a, err := filepath.Abs(p)
	if err != nil {
		return p
	}
	return a
}
