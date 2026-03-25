package scheduler

import (
	"log"
	"strconv"
	"strings"
	"sync"
	"time"

	"rssflow/api/internal/model"
	"rssflow/api/internal/service"
)

// Scheduler tracks per-feed timers and restarts them when feeds change.
type Scheduler struct {
	mu     sync.Mutex
	timers map[uint]*time.Timer
}

var Global = &Scheduler{timers: map[uint]*time.Timer{}}

// Start launches background goroutines:
//  1. A global tick every 15 minutes that syncs all timers.
//  2. An immediate sync on startup.
func (s *Scheduler) Start() {
	log.Println("[scheduler] starting")
	s.SyncAll()
	go func() {
		ticker := time.NewTicker(15 * time.Minute)
		for range ticker.C {
			s.SyncAll()
		}
	}()
}

// SyncAll reads the DB and ensures every active feed has a running timer
// at its minimum configured frequency.
func (s *Scheduler) SyncAll() {
	var feeds []model.Feed
	model.DB.Where("active = ?", true).Find(&feeds)

	s.mu.Lock()
	defer s.mu.Unlock()

	active := make(map[uint]bool)
	for i := range feeds {
		f := &feeds[i]
		active[f.ID] = true
		minFreq := minFreqMinutes(f.Freqs)
		if minFreq <= 0 {
			continue
		}
		interval := time.Duration(minFreq) * time.Minute

		if _, exists := s.timers[f.ID]; !exists {
			s.schedule(f, interval)
		}
	}

	// Remove timers for deleted/deactivated feeds
	for id, t := range s.timers {
		if !active[id] {
			t.Stop()
			delete(s.timers, id)
		}
	}
}

// RescheduleFeeed forces a reschedule for a specific feed (call after create/update).
func (s *Scheduler) RescheduleFeed(feedID uint) {
	var feed model.Feed
	if err := model.DB.First(&feed, feedID).Error; err != nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	if t, ok := s.timers[feedID]; ok {
		t.Stop()
		delete(s.timers, feedID)
	}
	if !feed.Active {
		return
	}
	minFreq := minFreqMinutes(feed.Freqs)
	if minFreq <= 0 {
		return
	}
	s.schedule(&feed, time.Duration(minFreq)*time.Minute)
}

func (s *Scheduler) schedule(f *model.Feed, interval time.Duration) {
	id := f.ID
	url := f.URL
	log.Printf("[scheduler] feed=%d interval=%v url=%s", id, interval, url)

	var tick func()
	tick = func() {
		var feed model.Feed
		if err := model.DB.First(&feed, id).Error; err != nil {
			return
		}
		service.FetchFeed(&feed)

		s.mu.Lock()
		s.timers[id] = time.AfterFunc(interval, tick)
		s.mu.Unlock()
	}

	s.timers[f.ID] = time.AfterFunc(interval, tick)
}

func minFreqMinutes(freqStr string) int {
	min := 0
	for _, part := range strings.Split(freqStr, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		v, err := strconv.Atoi(part)
		if err != nil || v <= 0 {
			continue
		}
		if min == 0 || v < min {
			min = v
		}
	}
	return min
}
