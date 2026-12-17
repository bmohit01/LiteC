package linker

import (
	"reflect"
	"testing"
)

func TestDetectFlags(t *testing.T) {
	files := []SourceFile{
		{
			Path: "src/main.c",
			Content: `
#include <stdio.h>
#include <math.h>
#include <pthread.h>
#include <sqlite3.h>
#include <omp.h>
#include "math_utils.h"
`,
		},
		{
			Path: "src/math_utils.c",
			Content: `
#include <gsl/gsl_math.h>
#include <zlib.h>
`,
		},
	}

	flags, headers := DetectFlags(files, "gcc-c17")
	wantFlags := []string{"-fopenmp", "-lgsl", "-lgslcblas", "-lm", "-lpthread", "-lsqlite3", "-lz"}
	if !reflect.DeepEqual(flags, wantFlags) {
		t.Fatalf("got flags %v, want %v", flags, wantFlags)
	}
	if len(headers) != 6 {
		t.Fatalf("expected 6 matched headers, got %v", headers)
	}

	// TCC should skip -fopenmp
	tccFlags, _ := DetectFlags(files, "tcc")
	for _, f := range tccFlags {
		if f == "-fopenmp" {
			t.Fatalf("tcc should not include -fopenmp")
		}
	}
}
