package processor

import (
	"reflect"
	"testing"
)

func TestShellNumbers(t *testing.T) {
	names := []string{
		"alice", "alice_shell_3", "alice_shell_1", "alice-b_shell_2", "bob_shell_4",
		"alice_shell_01", "alice_shell_+5", "alice_shell_0", "alice_shell_1000", "alice_shell_x", "alice_shell_",
	}
	if got := shellNumbers(names, "alice"); !reflect.DeepEqual(got, []int{1, 3}) {
		t.Fatalf("alice: %v", got)
	}
	if got := shellNumbers(names, "alice-b"); !reflect.DeepEqual(got, []int{2}) {
		t.Fatalf("alice-b: %v", got)
	}
	if got := shellNumbers(nil, "alice"); got == nil || len(got) != 0 {
		t.Fatalf("none: %v (want [])", got)
	}
}
