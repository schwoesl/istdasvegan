# Development shell for NixOS (and Nix users): run `nix-shell` in the repo root.
# Other systems install Node 24 and DuckDB directly; npm provides the rest.
{ pkgs ? import <nixpkgs> { } }:

pkgs.mkShell {
  packages = [
    pkgs.nodejs_24
    pkgs.biome
    pkgs.duckdb
    pkgs.shellcheck
  ];

  # The Biome binary from npm is dynamically linked for generic Linux and does
  # not run on NixOS; use the nixpkgs build instead. Keep the npm version in
  # package.json equal to this one so lint results match on all systems.
  BIOME_BINARY = "${pkgs.biome}/bin/biome";
}
