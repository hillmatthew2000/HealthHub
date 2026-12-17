package handlers

import (
	"bytes"
	"encoding/json"
	"net/http"
	"sync"

	"github.com/gin-gonic/gin"
	"github.com/gin-gonic/gin/render"
)

// writeJSON sends v as the JSON response with status, byte for byte as
// c.JSON would. c.JSON marshals into a new slice for every response, as
// large as the response; writeJSON encodes into a pooled buffer instead,
// which matters for list pages of encrypted records decoded for the
// response.
func writeJSON(c *gin.Context, status int, v any) {
	c.Render(status, pooledJSON{data: v})
}

// maxPooledJSONBuffer keeps the rare very large response from pinning its
// buffer in the pool.
const maxPooledJSONBuffer = 1 << 20

var jsonBuffers = sync.Pool{New: func() any { return new(bytes.Buffer) }}

// pooledJSON is a render.Render that writes what render.JSON writes: the
// same Content-Type and the bytes of json.Marshal. json.Encoder escapes
// HTML as json.Marshal does; it also ends the value with a newline, which
// is not sent.
type pooledJSON struct {
	data any
}

func (r pooledJSON) WriteContentType(w http.ResponseWriter) {
	render.JSON{}.WriteContentType(w)
}

func (r pooledJSON) Render(w http.ResponseWriter) error {
	r.WriteContentType(w)
	buf := jsonBuffers.Get().(*bytes.Buffer)
	buf.Reset()
	defer func() {
		if buf.Cap() <= maxPooledJSONBuffer {
			jsonBuffers.Put(buf)
		}
	}()
	if err := json.NewEncoder(buf).Encode(r.data); err != nil {
		return err
	}
	b := buf.Bytes()
	_, err := w.Write(b[:len(b)-1])
	return err
}
