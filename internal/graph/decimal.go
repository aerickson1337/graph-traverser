package graph

import (
	"fmt"
	"math"
	"math/big"
	"strconv"
	"strings"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
)

// FormatDecimal writes a decimal without changing its scale.
func FormatDecimal(d *gremlingo.BigDecimal) string {
	digits := d.UnscaledValue.String()
	sign := ""
	if strings.HasPrefix(digits, "-") {
		sign, digits = "-", digits[1:]
	}
	switch scale := int(d.Scale); {
	case scale == 0:
		return sign + digits
	case scale < 0: // keep the scale: 1E+3 and 1000 are different BigDecimals
		return fmt.Sprintf("%s%sE+%d", sign, digits, -scale)
	default:
		if len(digits) <= scale {
			digits = strings.Repeat("0", scale-len(digits)+1) + digits
		}
		return sign + digits[:len(digits)-scale] + "." + digits[len(digits)-scale:]
	}
}

func parseDecimal(s string) (*gremlingo.BigDecimal, error) {
	var exp, scale int64
	if i := strings.IndexAny(s, "eE"); i >= 0 {
		n, err := strconv.ParseInt(s[i+1:], 10, 32)
		if err != nil {
			return nil, errValue
		}
		s, exp = s[:i], n
	}
	if whole, fraction, ok := strings.Cut(s, "."); ok {
		scale = int64(len(fraction))
		s = whole + fraction
	}
	n, ok := new(big.Int).SetString(s, 10)
	scale -= exp
	if !ok || scale < math.MinInt32 || scale > math.MaxInt32 {
		return nil, errValue
	}
	return &gremlingo.BigDecimal{Scale: int32(scale), UnscaledValue: *n}, nil
}
