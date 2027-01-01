CC       ?= clang
CXX      ?= clang++
CFLAGS   ?= -std=c11 -O3 -Wall -Wextra -Werror -Iinclude
CXXFLAGS ?= -std=c++17 -O3 -Wall -Wextra -Werror -Iinclude
LDFLAGS  ?= -lm
PYTHON   ?= /Volumes/ogma-store/zombie-engine-train/train/.venv/bin/python
EXPORT   ?= ../engine_export

.PHONY: all test clean

all: build/libzlab_sdk.a build/libzlab_brains.dylib build/test_int8w_parity build/test_heightfield build/test_horde_10k build/test_cpp_compat

build:
	mkdir -p build

build/zlab_int8w.o: src/zlab_int8w.c include/zlab_int8w.h | build
	$(CC) $(CFLAGS) -fPIC -c $< -o $@

build/zlab_brains.o: src/zlab_brains.c include/zlab_brains.h | build
	$(CC) $(CFLAGS) -fPIC -c $< -o $@

build/zlab_heightfield.o: src/zlab_heightfield.c include/zlab_heightfield.h | build
	$(CC) $(CFLAGS) -fPIC -c $< -o $@

build/zlab_crowd.o: src/zlab_crowd.c include/zlab_crowd.h include/zlab_brains.h | build
	$(CC) $(CFLAGS) -fPIC -c $< -o $@

build/libzlab_sdk.a: build/zlab_int8w.o build/zlab_brains.o build/zlab_heightfield.o build/zlab_crowd.o
	ar rcs $@ $^

build/libzlab_brains.dylib: build/zlab_brains.o
	$(CC) -shared $< $(LDFLAGS) -o $@

build/test_int8w_parity: tests/test_int8w_parity.c build/zlab_int8w.o | build
	$(CC) $(CFLAGS) $^ $(LDFLAGS) -o $@

build/test_heightfield: tests/test_heightfield.c build/zlab_heightfield.o | build
	$(CC) $(CFLAGS) $^ $(LDFLAGS) -o $@

build/test_horde_10k: tests/test_horde_10k.c build/zlab_crowd.o build/zlab_brains.o | build
	$(CC) $(CFLAGS) $^ $(LDFLAGS) -o $@

build/test_cpp_compat: tests/test_cpp_compat.cpp build/libzlab_sdk.a | build
	$(CXX) $(CXXFLAGS) $< build/libzlab_sdk.a $(LDFLAGS) -o $@

test: all
	./build/test_int8w_parity $(EXPORT)
	$(PYTHON) tests/test_brains_parity.py $(EXPORT)
	./build/test_heightfield
	./build/test_horde_10k $(EXPORT)
	./build/test_cpp_compat $(EXPORT)

clean:
	rm -rf build
