#!/usr/bin/env bash
(( count = 0 ))
(( count++ ))
(( count += 5, count *= 2 ))
(( total = count ** 2 % 7 ))
echo "$(( 16#ff + 8#17 + 2#1010 ))"
echo "$(( (1 << 4) | 3 & ~1 ^ 2 ))"
max=$(( count > total ? count : total ))
if (( max >= 10 && total != 0 )); then
  echo "max=$max"
fi
for (( i = 0, j = 10; i < j; i++, j-- )); do
  echo "$i $j"
done
let "x = 5 * 3" y=x+1
echo $(( -x + +y ))
n=7
echo $(( n-- )) $(( --n )) $(( n /= 2 ))
arr=(1 2 3)
echo $(( arr[1] + arr[2] * ${#arr[@]} ))
declare -i int_var=42
int_var+=8
(( int_var > 49 )) || exit 1
