#!/usr/bin/env bash
# Installs pinned releases of the check tools into ~/.local/bin, verified by checksum, so that a
# compromised or moved release cannot run in our pipeline.
#   .github/scripts/install-tool.sh gitleaks trivy actionlint cargo-deny maestro
set -euo pipefail

bin="$HOME/.local/bin"
mkdir -p "$bin"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

fetch() { # url sha256 file
  curl --proto '=https' --tlsv1.2 -fsSL --retry 3 -o "$tmp/$3" "$1"
  # Compared here: Linux and macOS ship different tools with different check options.
  local actual
  if command -v sha256sum >/dev/null; then
    actual="$(sha256sum "$tmp/$3")"
  else
    actual="$(shasum -a 256 "$tmp/$3")"
  fi
  if [[ ${actual%% *} != "$2" ]]; then
    echo "checksum of $1 does not match" >&2
    exit 1
  fi
}

for tool in "$@"; do
  case "$tool" in
    gitleaks)
      fetch https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz \
        551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb "$tool.tar.gz"
      tar -xzf "$tmp/$tool.tar.gz" -C "$bin" gitleaks
      ;;
    trivy)
      fetch https://github.com/aquasecurity/trivy/releases/download/v0.77.0/trivy_0.77.0_Linux-64bit.tar.gz \
        c9504e6ff8184b91e8e7266c84ad8538f76347f1e5488e07cb083855883cd9a6 "$tool.tar.gz"
      tar -xzf "$tmp/$tool.tar.gz" -C "$bin" trivy
      ;;
    actionlint)
      fetch https://github.com/rhysd/actionlint/releases/download/v1.7.12/actionlint_1.7.12_linux_amd64.tar.gz \
        8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8 "$tool.tar.gz"
      tar -xzf "$tmp/$tool.tar.gz" -C "$bin" actionlint
      ;;
    cargo-deny)
      name=cargo-deny-0.22.2-x86_64-unknown-linux-musl
      fetch "https://github.com/EmbarkStudios/cargo-deny/releases/download/0.22.2/$name.tar.gz" \
        9f831cfb5d03a5093c0810091a7bd3b5e4724a1288cbe5718d8ce8cef2590adf "$tool.tar.gz"
      tar -xzf "$tmp/$tool.tar.gz" -C "$tmp"
      install "$tmp/$name/cargo-deny" "$bin/cargo-deny"
      ;;
    cargo-llvm-cov)
      fetch https://github.com/taiki-e/cargo-llvm-cov/releases/download/v0.9.4/cargo-llvm-cov-x86_64-unknown-linux-musl.tar.gz \
        bbb821cd0a04d712d80a667724b86139373fdf534e51cdbf158ece6d90613267 "$tool.tar.gz"
      tar -xzf "$tmp/$tool.tar.gz" -C "$bin" cargo-llvm-cov
      ;;
    maestro)
      fetch https://github.com/mobile-dev-inc/Maestro/releases/download/cli-2.13.0/maestro.zip \
        ccc536679ed35e3a84b7e9e5c364f2371204c291fb331fec8c00e3e496dda5ff "$tool.zip"
      unzip -q -o "$tmp/$tool.zip" -d "$HOME/.local/maestro"
      ln -sf "$HOME/.local/maestro/maestro/bin/maestro" "$bin/maestro"
      ;;
    *)
      echo "unknown tool: $tool" >&2
      exit 1
      ;;
  esac
  echo "installed $tool"
done

if [ -n "${GITHUB_PATH:-}" ]; then echo "$bin" >>"$GITHUB_PATH"; fi
