package store

import (
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
)

// registerUUID makes a connection encode and scan uuid.UUID values directly
// in the binary format.
//
// pgx does not know uuid.UUID. It encodes one through its driver.Valuer
// method: it formats the UUID as a string, fails to encode the string as a
// binary uuid, builds an error for that, parses the string back and then
// encodes the result. Scanning goes through sql.Scanner the same way in
// reverse: the 16 bytes are formatted as a string that uuid.Scan parses. Every
// ID parameter, every ID column of every row and every element of an ID
// array pays for this. The codec registered here copies the 16 bytes
// instead; the bytes sent and the values scanned are the same.
func registerUUID(m *pgtype.Map) {
	t := &pgtype.Type{Name: "uuid", OID: pgtype.UUIDOID, Codec: uuidCodec{}}
	m.RegisterType(t)
	m.RegisterType(&pgtype.Type{Name: "_uuid", OID: pgtype.UUIDArrayOID, Codec: &pgtype.ArrayCodec{ElementType: t}})
}

// uuidCodec is pgx's uuid codec with binary plans for uuid.UUID and
// *uuid.UUID. Every other value and format is left to pgx.
type uuidCodec struct {
	pgtype.UUIDCodec
}

func (c uuidCodec) PlanEncode(m *pgtype.Map, oid uint32, format int16, value any) pgtype.EncodePlan {
	if format == pgtype.BinaryFormatCode {
		switch value.(type) {
		case uuid.UUID:
			return encodePlanUUIDBinary{}
		case *uuid.UUID:
			// A nil pointer never gets here: pgx sends NULL for it.
			return encodePlanUUIDPointerBinary{}
		}
	}
	return c.UUIDCodec.PlanEncode(m, oid, format, value)
}

func (c uuidCodec) PlanScan(m *pgtype.Map, oid uint32, format int16, target any) pgtype.ScanPlan {
	if _, ok := target.(*uuid.UUID); ok && format == pgtype.BinaryFormatCode {
		return scanPlanBinaryUUID{}
	}
	return c.UUIDCodec.PlanScan(m, oid, format, target)
}

type encodePlanUUIDBinary struct{}

func (encodePlanUUIDBinary) Encode(value any, buf []byte) ([]byte, error) {
	u := value.(uuid.UUID)
	return append(buf, u[:]...), nil
}

type encodePlanUUIDPointerBinary struct{}

func (encodePlanUUIDPointerBinary) Encode(value any, buf []byte) ([]byte, error) {
	u := value.(*uuid.UUID)
	if u == nil {
		return nil, nil
	}
	return append(buf, u[:]...), nil
}

type scanPlanBinaryUUID struct{}

// Scan copies a binary uuid into a *uuid.UUID. Like uuid.UUID's Scan
// method, which pgx used before, it leaves the target unchanged for NULL;
// nullable columns are scanned into a **uuid.UUID, which pgx sets to nil.
func (scanPlanBinaryUUID) Scan(src []byte, dst any) error {
	if src == nil {
		return nil
	}
	if len(src) != len(uuid.UUID{}) {
		return fmt.Errorf("invalid length for UUID: %v", len(src))
	}
	copy(dst.(*uuid.UUID)[:], src)
	return nil
}
