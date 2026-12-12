package privatefiles

import (
	"fmt"
	"os"
	"path/filepath"
)

// Lock holds an OS lock until Close or process exit, including abnormal exit.
// Keep the lock file: unlinking it permits another process to lock a new inode.
func Lock(dir string) (*os.File, error) {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	f, err := os.OpenFile(filepath.Join(dir, ".studio.lock"), os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	if err = lockFile(f); err != nil {
		f.Close()
		return nil, fmt.Errorf("data directory is already in use or cannot be locked: %w", err)
	}
	return f, nil
}
