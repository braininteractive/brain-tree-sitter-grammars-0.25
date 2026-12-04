#!/usr/bin/env bash
diff <(sort a.txt) <(sort b.txt)
tee >(gzip > out.gz) >(wc -l >&2) < input.txt > /dev/null
make 2>&1 | tee build.log
make |& tee build.log
command_that_fails &> /dev/null
echo "append both" &>> all.log
echo "to stderr" >&2
echo "also stderr" 1>&2
ls missing 2> /dev/null
ls missing 2>> errors.log
exec 3> fd3.txt
echo "via fd 3" >&3
exec 3>&-
exec {logfd}> app.log
echo "dynamic fd" >&"$logfd"
exec {logfd}>&-
exec {in}< /etc/hosts
read -r line <&"$in"
exec {in}<&-
cat < input.txt > output.txt
echo clobber >| forced.txt
exec 4<> rw.txt
: > truncated.txt
while read -r line; do echo "$line"; done < <(printf 'a\nb\n')
{ echo one; echo two; } > grouped.txt 2>&1
