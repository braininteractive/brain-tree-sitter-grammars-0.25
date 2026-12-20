#!/usr/bin/env zsh
# Alternate forms of complex commands.
if [[ -n $HOME ]] {
  print home
} elif [[ -n $USER ]] {
  print user
} else {
  print none
}
for f (*.zsh(N)) print $f
for key value (a 1 b 2) print $key=$value
foreach name (one two three)
  print $name
end
repeat 3 print again
while (( count-- > 0 )) {
  print $count
}
{
  print trying
} always {
  print cleaning up
}
case $OSTYPE {
  (darwin*) print mac ;|
  linux*) print linux ;;
  *) print other ;;
}
() {
  local tmp=$1
  print $tmp
} argument
function greet hello {
  print "hi $1"
}
coproc cat
sleep 1 &!
sleep 2 &|
print -r -- data >! out.txt
print -r -- more >>| out.txt
