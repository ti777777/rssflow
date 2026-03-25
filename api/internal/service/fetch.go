package service

import (
	"context"
	"log"
	"strings"
	"time"

	"github.com/mmcdole/gofeed"
	"rssflow/api/internal/model"
)

var parser = gofeed.NewParser()

// FetchFeed downloads and upserts items for a single feed.
func FetchFeed(feed *model.Feed) {
	log.Printf("[fetch] start  feed=%d url=%s", feed.ID, feed.URL)

	_, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	parsed, err := parser.ParseURL(feed.URL)
	if err != nil {
		log.Printf("[fetch] error  feed=%d: %v", feed.ID, err)
		return
	}

	now := time.Now()
	count := 0
	for _, entry := range parsed.Items {
		guid := entry.GUID
		if guid == "" {
			guid = entry.Link
		}
		if guid == "" {
			continue
		}

		pub := now
		if entry.PublishedParsed != nil {
			pub = *entry.PublishedParsed
		} else if entry.UpdatedParsed != nil {
			pub = *entry.UpdatedParsed
		}

		summary := entry.Description
		if summary == "" {
			summary = entry.Content
		}
		// Strip HTML tags (simple approach)
		summary = stripTags(summary)
		if len(summary) > 500 {
			summary = summary[:500] + "…"
		}

		item := model.FeedItem{
			FeedID:      feed.ID,
			GUID:        guid,
			Title:       entry.Title,
			Summary:     summary,
			Link:        entry.Link,
			PublishedAt: pub,
			FetchedAt:   now,
		}
		if entry.Author != nil {
			item.Author = entry.Author.Name
		}

		// Upsert: insert if GUID not seen for this feed
		model.DB.Where(model.FeedItem{FeedID: feed.ID, GUID: guid}).
			Attrs(item).
			FirstOrCreate(&item)
		count++
	}

	log.Printf("[fetch] done   feed=%d items=%d", feed.ID, count)
}

// FetchAllActive refreshes every active feed in the DB.
func FetchAllActive() {
	var feeds []model.Feed
	model.DB.Where("active = ?", true).Find(&feeds)
	log.Printf("[fetch] refreshing %d active feeds", len(feeds))
	for i := range feeds {
		FetchFeed(&feeds[i])
	}
}

func stripTags(s string) string {
	var b strings.Builder
	inTag := false
	for _, r := range s {
		switch {
		case r == '<':
			inTag = true
		case r == '>':
			inTag = false
		case !inTag:
			b.WriteRune(r)
		}
	}
	return strings.TrimSpace(b.String())
}
