package graph

import (
	"fmt"
	"strconv"
	"time"
)

// formatDate writes years outside 0 to 9999 with a sign and six digits, the way
// JavaScript writes and reads them.
func formatDate(d time.Time) string {
	d = d.UTC()
	if y := d.Year(); y < 0 || y > 9999 {
		return fmt.Sprintf("%+07d%s", y, d.Format("-01-02T15:04:05.000Z"))
	}
	return d.Format("2006-01-02T15:04:05.000Z")
}

func parseDate(s string) (any, error) {
	years := 0
	if len(s) > 7 && (s[0] == '+' || s[0] == '-') {
		y, err := strconv.Atoi(s[:7])
		if err != nil {
			return nil, errValue
		}
		// Read it as a year that Go knows, 2000 to 2399, which repeats the calendar.
		base := 2000 + ((y%400)+400)%400
		years, s = y-base, strconv.Itoa(base)+s[7:]
	}
	for _, layout := range []string{time.RFC3339Nano, "2006-01-02T15:04:05", "2006-01-02T15:04", "2006-01-02"} {
		if d, err := time.Parse(layout, s); err == nil {
			return d.UTC().AddDate(years, 0, 0), nil
		}
	}
	return nil, errValue
}

// formatDuration writes a duration like Java does: PT1H30M.
func formatDuration(d time.Duration) string {
	if d == 0 {
		return "PT0S"
	}
	hours, minutes, rest := d/time.Hour, d%time.Hour/time.Minute, d%time.Minute
	out := "PT"
	if hours != 0 {
		out += fmt.Sprintf("%dH", hours)
	}
	if minutes != 0 {
		out += fmt.Sprintf("%dM", minutes)
	}
	if rest != 0 {
		out += strconv.FormatFloat(rest.Seconds(), 'f', -1, 64) + "S"
	}
	return out
}
