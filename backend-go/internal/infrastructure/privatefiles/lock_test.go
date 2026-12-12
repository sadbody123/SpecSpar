package privatefiles

import "testing"

func TestExclusiveLockAndRelease(t *testing.T) {
	dir := t.TempDir()
	first, err := Lock(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer first.Close()
	if second, err := Lock(dir); err == nil {
		second.Close()
		t.Fatal("concurrent owner accepted")
	}
	if err := first.Close(); err != nil {
		t.Fatal(err)
	}
	third, err := Lock(dir)
	if err != nil {
		t.Fatal("lock not released", err)
	}
	third.Close()
}
