---
name: dpt
description: Use the digital-paper-rs dpt CLI to connect to Sony Digital Paper or compatible readers, inspect and organize their PDF libraries, transfer documents, or synchronize a specific folder. Use for RP1 and CP1 device operations over USB Ethernet or Wi-Fi.
---

# Digital Paper CLI

## Connect and inspect

- Use the Blood branch’s `dpt` CLI. Run `make release` in the checkout and use `target/blood/release/dpt`. The build requires Blood 0.0.26, libcurl and OpenSSL. See the repository README for `make bootstrap`. Use `dpt <command> --help` for exact arguments.
- Start with `dpt list-documents` or `dpt list-folders`. The CLI discovers a reader when no address is provided. With multiple readers, use the known `--addr` or `--serial` before the subcommand and confirm which reader answers before writes.
- For USB Ethernet, try `dpt --addr digitalpaper.local list-documents`. If it fails, check whether the reader appears as a USB network interface and whether the hostname resolves on that link. A link-local IPv6 address needs its interface scope. See the [USB Ethernet guide](https://github.com/janten/dpt-rp1-py/blob/master/docs/linux-ethernet-over-usb.md) for bringing up the link. A restricted shell can fail to reach an otherwise working USB network interface. Compare host and sandbox behavior before diagnosing the reader.
- Use `dpt --addr <address> register` when pairing is needed. It asks for the PIN displayed on the reader. Credentials live under `DPT_CONFIG_DIR`, `$XDG_CONFIG_HOME/dpt`, or `~/.config/dpt`. Keep the PIN and private key out of logs and reports.
- Device paths live under `Document/`. Quote paths with spaces or Unicode. `list-documents` and `list-folders` emit successive pretty-printed JSON objects. For example, `dpt list-documents | jq -r '.path'` prints the paths. Check the `dpt` exit status before treating a listing as complete.

## Transfer and organize

```bash
dpt document-info 'Document/Books/Example.pdf'
dpt new-folder 'Document/Books/Reference'
dpt upload './Example.pdf' 'Document/Books/Reference/Example.pdf'
dpt download 'Document/Books/Reference/Example.pdf' './Downloaded Example.pdf'
dpt move-document 'Document/Books/Reference/Example.pdf' 'Document/Books/Reference/Example - Author.pdf'
```

- `upload` can replace an existing remote PDF, and `download` can overwrite an existing local file. Check the full destination before either operation. For important transfers, read back the destination and compare file sizes or the downloaded bytes.
- For bulk organization, capture a fresh inventory, prepare an old-to-new path mapping, and check that sources exist and destinations are unique and unoccupied. Create destination folders and use `move-document` for both moves and renames. It updates the path of the existing entry, keeping the PDF and its embedded metadata in place. After a partial failure, list again before resuming. Verify each new path and check for leftover documents under the exact old folder path before removing an empty folder.
- Treat `document-info` as one source of bibliographic evidence. Blank fields, `output` titles, and converter names are common. Cross-check against the original filename and a reliable catalog when needed. Preserve known authors, edition or volume numbers, language, and other details that distinguish versions. Name changes alone leave the PDF title and author fields as they were.
- Verify suspected duplicates by downloading both to distinct temporary files and comparing hashes. Keep both when the bytes differ unless the user requests an edition-level review. Deletion commands act immediately, including `delete-folder`. Use the inventory to confirm what the requested deletion would affect.

## Synchronize PDFs

- Use `dpt sync '<local-folder>' 'Document/<remote-folder>'` with an explicit, dedicated folder pair. Sync is bidirectional and can propagate deletions in either direction. It stores a `.sync` checkpoint in the local folder. Keep a separate checkpoint per folder pair and review the displayed counts before proceeding. The CLI has no read-only dry run. The Blood client checks the inventory before prompting. Cancelling leaves the reader clock, remote folders, documents and checkpoint unchanged. Put `--yes` before `sync` to skip confirmation. After a failed sync, inspect both sides before retrying.
- For generated PDFs, upload changed exports to a dedicated folder when the intended flow is one-way. Save an annotated device copy before replacing the PDF it belongs to. Use versioned filenames when pagination changes and the older annotations still matter.
