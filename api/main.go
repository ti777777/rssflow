package main

import (
	"io/fs"
	"log"
	"net/http"
	"os"
	"strings"

	"github.com/gin-gonic/gin"
	"rssflow/api/internal/handler"
	"rssflow/api/internal/middleware"
	"rssflow/api/internal/model"
	"rssflow/api/internal/scheduler"
)

func main() {
	// ── Config ──────────────────────────────────────────
	dsn := os.Getenv("DB_DSN")
	if dsn == "" {
		dsn = "rssflow.db"
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	// ── Database ─────────────────────────────────────────
	model.InitDB(dsn)

	// ── Scheduler ────────────────────────────────────────
	scheduler.Global.Start()

	// ── Router ───────────────────────────────────────────
	r := gin.Default()

	// ── Public routes ────────────────────────────────────
	auth := r.Group("/api/auth")
	{
		auth.POST("/register", handler.Register)
		auth.POST("/login", handler.Login)
		auth.POST("/logout", middleware.Auth(), handler.Logout)
		auth.GET("/me", middleware.Auth(), handler.Me)
	}

	// ── Protected routes ─────────────────────────────────
	api := r.Group("/api", middleware.Auth())
	{
		feeds := api.Group("/feeds")
		{
			feeds.GET("", handler.ListFeeds)
			feeds.POST("", handler.CreateFeed)
			feeds.GET("/:id", handler.GetFeed)
			feeds.PUT("/:id", handler.UpdateFeed)
			feeds.DELETE("/:id", handler.DeleteFeed)
			feeds.POST("/:id/refresh", handler.RefreshFeed)
		}

		api.GET("/items", handler.ListItems)
	}

	// ── Frontend static files ─────────────────────────────
	distFS, err := fs.Sub(staticFiles, "web/dist")
	if err != nil {
		log.Fatal(err)
	}
	fileServer := http.FileServer(http.FS(distFS))

	r.NoRoute(func(c *gin.Context) {
		path := strings.TrimPrefix(c.Request.URL.Path, "/")
		if path == "" {
			path = "index.html"
		}
		// Serve file if it exists, otherwise SPA fallback to index.html
		f, err := distFS.Open(path)
		if err == nil {
			f.Close()
			fileServer.ServeHTTP(c.Writer, c.Request)
			return
		}
		data, err := fs.ReadFile(distFS, "index.html")
		if err != nil {
			c.Status(http.StatusInternalServerError)
			return
		}
		c.Data(http.StatusOK, "text/html; charset=utf-8", data)
	})

	log.Printf("RSSFlow API listening on :%s", port)
	if err := r.Run(":" + port); err != nil {
		log.Fatal(err)
	}
}
