package handlers

import (
	"bytes"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/hillmatthew2000/HealthHub/internal/models"
)

// render runs one of the JSON writers on a fresh context.
func renderWith(write func(*gin.Context, int, any), status int, v any) (*httptest.ResponseRecorder, *gin.Context) {
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodGet, "/", nil)
	write(c, status, v)
	return w, c
}

func ginJSON(c *gin.Context, status int, v any) { c.JSON(status, v) }

// writeJSON must send exactly what c.JSON sent: status, headers and body,
// for every kind of value the handlers return, and fail the same way.
func TestWriteJSONMatchesGin(t *testing.T) {
	gin.SetMode(gin.TestMode)
	birth := models.NewDate(1984, 3, 2)
	v := 0.0
	values := map[string]any{
		"patient page": newPage([]models.Patient{{
			ID: "p1", Active: true, Gender: "female", BirthDate: &birth,
			Name:      []models.Name{{Family: "O'Brien <&> \u2028\u2029", Given: []string{"Zo\u00eb", "\xff invalid"}}},
			CreatedAt: time.Date(2026, 1, 2, 3, 4, 5, 6, time.UTC),
		}}, 1, 20, 1),
		"empty page":  newPage[models.Observation](nil, 3, 20, 41),
		"list":        newList([]models.Observation{{ID: "o1", ValueQuantity: &models.Quantity{Value: &v}}}),
		"empty list":  newList[models.Observation](nil),
		"health":      HealthStatus{Status: "alive", Version: "v1 <b>"},
		"nil":         nil,
		"string":      "a\tb\"c</script>",
		"map":         map[string]any{"b": 1, "a": []int(nil)},
		"unsupported": map[string]any{"f": math.NaN()},
		"channel":     make(chan int),
	}
	for name, value := range values {
		for _, status := range []int{http.StatusOK, http.StatusCreated} {
			want, wantCtx := renderWith(ginJSON, status, value)
			got, gotCtx := renderWith(writeJSON, status, value)
			if got.Code != want.Code {
				t.Errorf("%s: status %d, gin %d", name, got.Code, want.Code)
			}
			if !bytes.Equal(got.Body.Bytes(), want.Body.Bytes()) {
				t.Errorf("%s: body\n%q\ngin\n%q", name, got.Body.Bytes(), want.Body.Bytes())
			}
			if g, w := got.Header(), want.Header(); len(g) != len(w) || g.Get("Content-Type") != w.Get("Content-Type") {
				t.Errorf("%s: headers %v, gin %v", name, g, w)
			}
			if len(gotCtx.Errors) != len(wantCtx.Errors) || gotCtx.IsAborted() != wantCtx.IsAborted() {
				t.Errorf("%s: errors %v aborted %v, gin %v %v", name, gotCtx.Errors, gotCtx.IsAborted(),
					wantCtx.Errors, wantCtx.IsAborted())
			}
		}
	}
}

// A buffer that grew for a huge response is not kept, and later responses
// are not affected by an earlier, longer one.
func TestWriteJSONReusesBuffersSafely(t *testing.T) {
	gin.SetMode(gin.TestMode)
	long := strings.Repeat("x", maxPooledJSONBuffer+10)
	for _, v := range []any{long, "short", map[string]string{"k": long[:100]}, "short"} {
		want, _ := renderWith(ginJSON, http.StatusOK, v)
		got, _ := renderWith(writeJSON, http.StatusOK, v)
		if !bytes.Equal(got.Body.Bytes(), want.Body.Bytes()) {
			t.Fatalf("body of %d bytes differs from gin's %d", got.Body.Len(), want.Body.Len())
		}
	}
}
