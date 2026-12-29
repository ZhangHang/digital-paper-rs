.PHONY: help bootstrap check test build build-release release standalone run-cli dpt-cli integration compare reference clean

VERSION := 0.0.26
SDK := $(CURDIR)/target/blood-sdk
LOCAL := $(SDK)/toolchains/v$(VERSION)/blood
BLOOD ?= $(if $(wildcard $(LOCAL)),$(LOCAL),blood)
COMPILER := $(if $(findstring /,$(BLOOD)),$(abspath $(BLOOD)),$(BLOOD))
PYTHON ?= python3
BIN := target/blood/dpt
RELEASE := target/blood/release/dpt
STANDALONE := target/blood/standalone/dpt
CURL := target/blood/curl-8.24.0
CURL_SHA256 := ceb3210eb2fb7b7fe7f461fb128da4eb7e71214717d7418ecfd01149041e7822
OPENSSL := /opt/homebrew/opt/openssl
BASE := 516fbfbf6cc22f13a3d420d4ded26171281bcc33
REF := target/reference/$(BASE)
RUST := $(REF)/target/release/dpt
FIRST := 0bd2c22bbf5372a25477191933b73784abdcecef
OLD := target/reference/$(FIRST)

help:
	@printf '%s\n' 'make bootstrap    Install the pinned Blood compiler locally' \
	  'make check        Check workspace and run lint' \
	  'make test         Run native Blood tests' \
	  'make build        Build target/blood/dpt' \
	  'make release      Build target/blood/release/dpt' \
	  'make standalone   Build target/blood/standalone/dpt with static curl and OpenSSL' \
	  'make run-cli ARGS="list-documents"' \
	  'make integration  Test against a loopback reader' \
	  'make compare      Compare both builds with Rust and the initial Blood rewrite'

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

$(CURL).tar.bz2:
	@mkdir -p $(@D)
	curl -fsSL https://curl.se/download/$(@F) -o $@.part
	echo "$(CURL_SHA256)  $@.part" | shasum -a 256 -c -
	mv $@.part $@

$(CURL)/lib/.libs/libcurl.a: $(CURL).tar.bz2 Makefile $(OPENSSL)/lib/libssl.a
	echo "$(CURL_SHA256)  $<" | shasum -a 256 -c -
	tar -xf $< -C target/blood
	cd $(CURL) && MACOSX_DEPLOYMENT_TARGET=15.0 ./configure \
	  --disable-shared --enable-static --with-openssl=$(OPENSSL) \
	  --without-apple-sectrust --without-apple-idn --without-libidn2 --without-libpsl \
	  --without-nghttp2 --without-zlib --without-brotli --without-zstd \
	  --disable-docs --disable-manual --disable-ldap --disable-ldaps --disable-dict \
	  --disable-file --disable-ftp --disable-gopher --disable-imap --disable-ipfs \
	  --disable-mqtt --disable-pop3 --disable-rtsp --disable-smtp --disable-telnet \
	  --disable-tftp --disable-websockets > configure.log 2>&1 || { tail -30 configure.log; exit 1; }
	MACOSX_DEPLOYMENT_TARGET=15.0 $(MAKE) -j6 -C $(CURL)/lib > $(CURL)/build.log 2>&1 || { tail -30 $(CURL)/build.log; exit 1; }
	@test -f $@ && touch $@

standalone: $(CURL)/lib/.libs/libcurl.a
	sh tools/standalone.sh "$(COMPILER)" "$(CURL)" "$(OPENSSL)" "$(dir $(STANDALONE))"

run-cli dpt-cli: build
	$(BIN) $(ARGS)

integration: release
	$(PYTHON) tests/integration.py $(RELEASE)

reference:
	mkdir -p $(REF) $(OLD)
	git archive --output=$(REF)/rust.tar $(BASE) Cargo.toml Cargo.lock apps crates
	tar -xf $(REF)/rust.tar -C $(REF)
	cargo build --release --locked --manifest-path $(REF)/Cargo.toml --target-dir $(REF)/target --bin dpt
	git archive --output=$(OLD)/blood.tar $(FIRST) workspace.blood apps pkg
	tar -xf $(OLD)/blood.tar -C $(OLD)
	cd $(OLD) && "$(COMPILER)" build --release dpt.main -o dpt

compare: release standalone reference
	$(PYTHON) tests/integration.py $(RELEASE) $(RUST)
	$(PYTHON) tests/integration.py $(STANDALONE) $(RUST)
	$(PYTHON) tests/compare.py $(RELEASE) $(RUST) $(REF) $(STANDALONE) $(OLD)

clean:
	rm -rf target/blood $(REF) $(OLD)
