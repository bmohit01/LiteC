import { WorkspaceFile } from '../types/voltc';

export const DEFAULT_PROJECT_NAME = 'voltc-starter';

export const DEFAULT_FILES: WorkspaceFile[] = [
  {
    path: 'include/math_utils.h',
    content: `#ifndef MATH_UTILS_H
#define MATH_UTILS_H

double hypotenuse(double a, double b);
unsigned long long factorial(int n);

#endif
`,
  },
  {
    path: 'src/math_utils.c',
    content: `#include <math.h>
#include "math_utils.h"

double hypotenuse(double a, double b) {
    return sqrt(a * a + b * b);
}

unsigned long long factorial(int n) {
    unsigned long long res = 1;
    for (int i = 2; i <= n; i++) {
        res *= (unsigned long long)i;
    }
    return res;
}
`,
  },
  {
    path: 'src/main.c',
    content: `#include <stdio.h>
#include "math_utils.h"

int main(void) {
    printf("Welcome to VoltC!\\n");
    printf("Hypotenuse(3, 4) = %.2f\\n", hypotenuse(3.0, 4.0));
    printf("10! = %llu\\n", factorial(10));

    int x = 0;
    printf("Enter an integer to double: ");
    fflush(stdout);
    if (scanf("%d", &x) == 1) {
        printf("2 * %d = %d\\n", x, x * 2);
    }
    return 0;
}
`,
  },
  {
    path: 'README.txt',
    content: `VoltC Multi-File Starter Project
================================
- All .c files in this workspace are automatically discovered and compiled together.
- Headers in ./include and . are automatically added via -I.
- Standard & extended libraries (#include <math.h>, <pthread.h>, <sqlite3.h>, etc.) are auto-linked.
`,
  },
];
