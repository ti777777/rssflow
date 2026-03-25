package model

import (
	"time"

	"gorm.io/gorm"
)

type User struct {
	ID        uint           `gorm:"primaryKey" json:"id"`
	Name      string         `gorm:"size:100;not null" json:"name"`
	Email     string         `gorm:"size:255;uniqueIndex;not null" json:"email"`
	Password  string         `gorm:"size:255;not null" json:"-"`
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`

	Feeds []Feed `gorm:"foreignKey:UserID" json:"feeds,omitempty"`
}

type Feed struct {
	ID        uint           `gorm:"primaryKey" json:"id"`
	UserID    uint           `gorm:"not null;index" json:"user_id"`
	URL       string         `gorm:"size:1024;not null" json:"url"`
	Name      string         `gorm:"size:255;not null" json:"name"`
	Tags      string         `gorm:"size:512" json:"tags"` // comma-separated
	Freqs     string         `gorm:"size:128" json:"freqs"` // comma-separated minutes
	Active    bool           `gorm:"default:true" json:"active"`
	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`

	Items []FeedItem `gorm:"foreignKey:FeedID" json:"items,omitempty"`
}

type FeedItem struct {
	ID          uint      `gorm:"primaryKey" json:"id"`
	FeedID      uint      `gorm:"not null;index" json:"feed_id"`
	GUID        string    `gorm:"size:1024;index" json:"guid"`
	Title       string    `gorm:"size:1024" json:"title"`
	Summary     string    `gorm:"type:text" json:"summary"`
	Link        string    `gorm:"size:1024" json:"link"`
	Author      string    `gorm:"size:255" json:"author"`
	PublishedAt time.Time `json:"published_at"`
	FetchedAt   time.Time `json:"fetched_at"`

	Feed *Feed `gorm:"foreignKey:FeedID" json:"feed,omitempty"`
}
