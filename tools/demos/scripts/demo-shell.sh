#!/usr/bin/env bash
# Shell for the tmux panes of the recording: no personal rc files and a short prompt.
exec bash --noprofile --rcfile <(printf '%s\n' "PS1='\[\e[1;36m\]acme-shop-demo\[\e[0m\] \$ '" "export QA_HARNESS_HOME=.qa-harness-home") -i
