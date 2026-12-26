PYTHON ?= python3
BLENDER ?= blender
EPISODE ?= episodes/01-mini-tear-tax

.PHONY: help new validate beat test stills render voice align plan audio assemble qa external

help:
	@echo "In This Town — production targets"
	@echo ""
	@echo "  make new SLUG=<slug> [TITLE=\"<title>\"] Scaffold a new episode from templates"
	@echo "  make validate [EPISODE=...]            Validate episode manifest + line contract"
	@echo "  make beat [EPISODE=...]                Run story beat checks"
	@echo "  make test                              Run Python unit tests"
	@echo "  make voice [EPISODE=...]               Generate Kokoro voice lines"
	@echo "  make align [EPISODE=...]               Align lines -> audio/words.json"
	@echo "  make plan [EPISODE=...]                Build voice-clock plan.json"
	@echo "  make audio [EPISODE=...]               Synthesize SFX + music beds"
	@echo "  make stills [EPISODE=...]              Blender 1-still-per-shot preview"
	@echo "  make render [EPISODE=...]              Blender full render -> frames/"
	@echo "  make assemble [EPISODE=...]            Mix, caption, encode -> renders/"
	@echo "  make qa [EPISODE=...]                  Run automated QA gates G1,G2,G4,G5,G6"
	@echo "  make external                          List external asset packs (sources.json)"
	@echo ""
	@echo "Vars: EPISODE=$(EPISODE) PYTHON=$(PYTHON) BLENDER=$(BLENDER)"

new:
	@if [ -z "$(SLUG)" ]; then echo "Usage: make new SLUG=<slug> [TITLE=\"<title>\"]"; exit 1; fi
	$(PYTHON) scripts/new_episode.py "$(SLUG)" $(if $(TITLE),--title "$(TITLE)")

validate:
	$(PYTHON) scripts/validate_episode.py $(EPISODE)

beat:
	$(PYTHON) scripts/beat_check.py $(EPISODE)

test:
	$(PYTHON) -m unittest discover -s scripts/tests -v

stills:
	$(BLENDER) --background --python tools/blender/render_blender.py -- --work $(EPISODE) --stills-only

render:
	$(BLENDER) --background --python tools/blender/render_blender.py -- --work $(EPISODE) --samples 16

voice:
	$(PYTHON) tools/gen_voice.py --work $(EPISODE)

align:
	$(PYTHON) tools/qa_transcribe.py --work $(EPISODE)

plan:
	$(PYTHON) tools/build_plan.py --work $(EPISODE)

audio:
	$(PYTHON) tools/gen_audio.py --work $(EPISODE)

assemble:
	$(PYTHON) tools/assemble.py --work $(EPISODE)

qa:
	$(PYTHON) tools/qa_gate.py --work $(EPISODE)

external:
	$(PYTHON) scripts/list_external_assets.py --list
