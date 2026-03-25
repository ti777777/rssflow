package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"rssflow/api/internal/middleware"
	"rssflow/api/internal/model"
	"rssflow/api/internal/service"
)

type feedReq struct {
	URL    string   `json:"url"    binding:"required,url"`
	Name   string   `json:"name"   binding:"required,min=1,max=255"`
	Tags   []string `json:"tags"`
	Freqs  []int    `json:"freqs"  binding:"required,min=1"`
	Active *bool    `json:"active"`
}

func ListFeeds(c *gin.Context) {
	uid := middleware.CurrentUserID(c)
	var feeds []model.Feed
	model.DB.Where("user_id = ?", uid).Find(&feeds)
	c.JSON(http.StatusOK, feeds)
}

func CreateFeed(c *gin.Context) {
	uid := middleware.CurrentUserID(c)
	var req feedReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	active := true
	if req.Active != nil {
		active = *req.Active
	}

	freqStrs := make([]string, len(req.Freqs))
	for i, f := range req.Freqs {
		freqStrs[i] = strconv.Itoa(f)
	}

	feed := model.Feed{
		UserID: uid,
		URL:    req.URL,
		Name:   req.Name,
		Tags:   strings.Join(req.Tags, ","),
		Freqs:  strings.Join(freqStrs, ","),
		Active: active,
	}
	if err := model.DB.Create(&feed).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Trigger an immediate fetch in the background
	go service.FetchFeed(&feed)

	c.JSON(http.StatusCreated, feed)
}

func GetFeed(c *gin.Context) {
	uid := middleware.CurrentUserID(c)
	id := c.Param("id")
	var feed model.Feed
	if err := model.DB.Where("id = ? AND user_id = ?", id, uid).First(&feed).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "feed not found"})
		return
	}
	c.JSON(http.StatusOK, feed)
}

func UpdateFeed(c *gin.Context) {
	uid := middleware.CurrentUserID(c)
	id := c.Param("id")
	var feed model.Feed
	if err := model.DB.Where("id = ? AND user_id = ?", id, uid).First(&feed).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "feed not found"})
		return
	}

	var req feedReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	freqStrs := make([]string, len(req.Freqs))
	for i, f := range req.Freqs {
		freqStrs[i] = strconv.Itoa(f)
	}

	feed.URL = req.URL
	feed.Name = req.Name
	feed.Tags = strings.Join(req.Tags, ",")
	feed.Freqs = strings.Join(freqStrs, ",")
	if req.Active != nil {
		feed.Active = *req.Active
	}

	model.DB.Save(&feed)
	c.JSON(http.StatusOK, feed)
}

func DeleteFeed(c *gin.Context) {
	uid := middleware.CurrentUserID(c)
	id := c.Param("id")
	if err := model.DB.Where("id = ? AND user_id = ?", id, uid).Delete(&model.Feed{}).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "feed not found"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "deleted"})
}

func ListItems(c *gin.Context) {
	uid := middleware.CurrentUserID(c)

	// Optional filter by feed_id
	feedID := c.Query("feed_id")

	// Pagination
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	size, _ := strconv.Atoi(c.DefaultQuery("size", "30"))
	if page < 1 { page = 1 }
	if size < 1 || size > 100 { size = 30 }
	offset := (page - 1) * size

	// Join through feeds to enforce ownership
	q := model.DB.
		Joins("JOIN feeds ON feeds.id = feed_items.feed_id").
		Where("feeds.user_id = ? AND feeds.deleted_at IS NULL", uid).
		Preload("Feed").
		Order("feed_items.published_at DESC").
		Limit(size).Offset(offset)

	if feedID != "" {
		q = q.Where("feed_items.feed_id = ?", feedID)
	}

	var items []model.FeedItem
	q.Find(&items)

	c.JSON(http.StatusOK, items)
}

func RefreshFeed(c *gin.Context) {
	uid := middleware.CurrentUserID(c)
	id := c.Param("id")
	var feed model.Feed
	if err := model.DB.Where("id = ? AND user_id = ?", id, uid).First(&feed).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "feed not found"})
		return
	}
	go service.FetchFeed(&feed)
	c.JSON(http.StatusAccepted, gin.H{"message": "refresh queued"})
}
