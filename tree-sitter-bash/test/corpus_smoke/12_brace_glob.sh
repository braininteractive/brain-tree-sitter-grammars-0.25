#!/usr/bin/env bash
shopt -s extglob globstar nullglob dotglob
echo {a,b,c}
echo file{1,2,3}.txt
echo {1..10}
echo {01..10..2}
echo {a..z..3}
echo {x,y}{1,2}
mkdir -p project/{src,tests,docs/{api,guide}}
cp config.yml{,.bak}
for f in *; do
  case $f in
    @(*.jpg|*.png)) echo "image: $f" ;;
    !(*.*)) echo "no extension: $f" ;;
    +([0-9])) echo "digits only: $f" ;;
    *([a-z])) echo "lowercase: $f" ;;
    ?(prefix-)name) echo "optional prefix: $f" ;;
  esac
  [[ $f == @(README|LICENSE) ]] && echo "doc: $f"
  [[ $f != +([[:space:]]) ]] || echo "blank"
done
rm -f -- **/*.pyc
ls [abc]*.txt [!x]* [[:upper:]]*
echo ~ ~/bin ~root
echo *.{sh,bash}
