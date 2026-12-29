.PHONY: help bootstrap check test build build-release release run-cli dpt-cli integration compare reference clean

VERSION := 0.0.26
SDK := $(CURDIR)/target/blood-sdk
LOCAL := $(SDK)/toolchains/v$(VERSION)/blood
BLOOD ?= $(if $(wildcard $(LOCAL)),$(LOCAL),blood)
PYTHON ?= python3
BIN := target/blood/dpt
RELEASE := target/blood/release/dpt
BASE := 516fbfbf6cc22f13a3d420d4ded26171281bcc33
REF := target/reference/$(BASE)
RUST := $(REF)/target/release/dpt

help:
	@printf '%s\n' 'make bootstrap    Install the pinned Blood compiler locally' \
	  'make check        Check workspace and run lint' \
	  'make test         Run native Blood tests' \
	  'make build        Build target/blood/dpt' \
	  'make release      Build target/blood/release/dpt' \
	  'make run-cli ARGS="list-documents"' \
	  'make integration  Test against a loopback reader' \
	  'make compare      Compare with the Rust release at $(BASE)'

bootstrap:
	mkdir -p "$(SDK)"
	curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/v$(VERSION)/tools/install/install.sh -o "$(SDK)/install.sh"
	sh "$(SDK)/install.sh" --root "$(SDK)" --version $(VERSION) --no-default
	"$(LOCAL)" --version

check:
	"$(BLOOD)" check
	"$(BLOOD)" lint

test:
	"$(BLOOD)" test --engine native

build:
	@mkdir -p $(dir $(BIN))
	"$(BLOOD)" build --dev dpt.main -o $(BIN)

build-release release:
	@mkdir -p $(dir $(RELEASE))
	"$(BLOOD)" build --release dpt.main -o $(RELEASE)

run-cli dpt-cli: build
	$(BIN) $(ARGS)

integration: release
	$(PYTHON) tests/integration.py $(RELEASE)

reference:
	mkdir -p $(REF)
	git archive --output=$(REF)/rust.tar $(BASE) Cargo.toml Cargo.lock apps crates
	tar -xf $(REF)/rust.tar -C $(REF)
	cargo build --release --locked --manifest-path $(REF)/Cargo.toml --target-dir $(REF)/target --bin dpt

compare: release reference
	$(PYTHON) tests/integration.py $(RELEASE) $(RUST)
	$(PYTHON) tests/compare.py $(RELEASE) $(RUST) $(REF)

clean:
	rm -rf target/blood target/reference/$(BASE)
