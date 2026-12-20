#!/usr/bin/env zsh
setopt extendedglob nullglob
recent=(**/*.log(.om[1,5]))
dirs=(*(/))
hidden=(.*(D))
images=( (#i)*.(jpg|png)(N) )
non_text=(^*.txt)
numbered=(file<1-10>.dat)
print -l $recent $dirs $hidden
if [[ $name == (#b)(*)-(<->) ]]; then
  print $match[1] $match[2]
fi
[[ $answer == (y|yes) ]] && print confirmed
case $reply in
  (#i)q*) print quit ;;
  <->) print number ;;
esac
