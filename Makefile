# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

SHELL=/bin/bash
.DEFAULT_GOAL := help

help: ## display this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-18s\033[0m %s\n", $$1, $$2}'

clean: ## remove build outputs
	npm run clean

build-lib: ## build the TypeScript package into lib/
	npm run build:lib

build-app: ## build the interface into share/ (what the wheel carries)
	npm run app:build

build-extension: ## build the Module Federation container into share/ (what other hosts load)
	npm run extension:build

build-jupyter: ## build the Jupyter server extension's page into datalayer_docs/jupyter/static
	npm run build:jupyter

build-view: ## build what draws a document in a conversation (`document_show`), which the server needs to start its tools
	npm run build:view

build: build-lib build-app build-extension build-view ## build everything the wheel carries

wheel: ## build the wheel and sdist (with whatever share/ holds; DATALAYER_DOCS_BUILD_JS=1 builds it)
	python -m build

.PHONY: bump bump-patch bump-minor bump-major

bump: ## bump the version in __version__.py and every copy, asking which part
	python dev/bump_version.py

bump-patch: ## bump the patch version (0.0.1 -> 0.0.2)
	python dev/bump_version.py patch

bump-minor: ## bump the minor version (0.0.1 -> 0.1.0)
	python dev/bump_version.py minor

bump-major: ## bump the major version (0.0.1 -> 1.0.0)
	python dev/bump_version.py major

test: ## run the TypeScript and Python tests
	npm test && python -m pytest tests/python -q

install: ## install the Python package in development mode
	pip install -e ".[test]"

server: ## serve the documents API and the built interface (`datalayer docs server`)
	datalayer docs server

dev-app: ## the interface on :5192 against a server on :8798
	npm run app:dev

examples: ## the editor's examples (Vite, :3211)
	npm run start:vite

start: ## the examples, with the Loro collaboration server beside them
	npx run-p -c start:vite loro:server

typedoc: ## generate the TypeScript API documentation
	rm -fr typedoc && npm run typedoc

publish-npm: clean build-lib ## publish @datalayer/docs by hand (CI does it on a tag)
	npm run check:pack
	npm publish --access public
	@echo open https://www.npmjs.com/package/@datalayer/docs

publish-pypi: ## build the Python package from a clean tree (CI publishes it on a tag)
	git clean -fdx -e node_modules && python -m build
	@echo twine upload ./dist/*
	@echo https://pypi.org/project/datalayer-docs/#history
