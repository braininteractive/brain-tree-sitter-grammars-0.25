#!/usr/bin/env zsh
# A small plugin in the usual style.
autoload -Uz compinit add-zsh-hook vcs_info
compinit -C
zstyle ':completion:*' menu select
zstyle ':vcs_info:git:*' formats '%b'
setopt prompt_subst auto_cd
unsetopt beep
alias -g G='| grep'
alias ll='ls -l'
_my_widget() {
  BUFFER="sudo $BUFFER"
  CURSOR=$#BUFFER
}
zle -N _my_widget
bindkey '^S' _my_widget
_my_precmd() { vcs_info }
add-zsh-hook precmd _my_precmd
PROMPT='%F{green}%n%f %~ ${vcs_info_msg_0_} %# '
print -P '%F{red}warning%f'
path=($HOME/bin $path)
export PATH
