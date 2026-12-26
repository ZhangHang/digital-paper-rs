.PHONY: help check test build build-release run-cli release clean dpt-cli

CLI_PKG := digital-paper-cli

help:
	@printf "%s\n" \
		"Targets:" \
		"  make check         - cargo check the whole workspace" \
		"  make test          - run workspace tests" \
		"  make build         - build the whole workspace" \
		"  make build-release - build the whole workspace in release mode" \
		"  make run-cli       - run the CLI (append ARGS='...')" \
		"  make dpt-cli       - legacy alias for run-cli" \
		"  make release       - release build" \
		"  make clean         - cargo clean"

check:
	cargo check

test:
	cargo test

build:
	cargo build

build-release:
	cargo build --release

run-cli:
	cargo run -p $(CLI_PKG) --bin dpt -- $(ARGS)

dpt-cli:
	@$(MAKE) run-cli ARGS="$(ARGS)"

release: build-release

clean:
	cargo clean
