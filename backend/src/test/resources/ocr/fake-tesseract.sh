#!/bin/sh
# Stands in for Tesseract in the tests: called as  fake-tesseract.sh <image> <outbase> -l <langs> tsv
# and writes the TSV Tesseract would write for an invented scanned page (2480 x 3508 px, 300 dpi).
[ "$3" = "-l" ] && [ "$4" = "deu+eng" ] && [ "$5" = "tsv" ] || { echo "unexpected arguments: $*" >&2; exit 3; }
T="$(printf '\t')"
{
  echo "level${T}page_num${T}block_num${T}par_num${T}line_num${T}word_num${T}left${T}top${T}width${T}height${T}conf${T}text"
  echo "1${T}1${T}0${T}0${T}0${T}0${T}0${T}0${T}2480${T}3508${T}-1${T}"
  echo "5${T}1${T}1${T}1${T}1${T}1${T}880${T}300${T}720${T}90${T}93.1${T}Abendlicht"
  echo "5${T}1${T}2${T}1${T}1${T}1${T}1650${T}480${T}170${T}40${T}91.0${T}Musik:"
  echo "5${T}1${T}2${T}1${T}1${T}2${T}1840${T}480${T}150${T}40${T}90.2${T}Greta"
  echo "5${T}1${T}2${T}1${T}1${T}3${T}2010${T}480${T}240${T}40${T}89.7${T}Hoffmann"
  echo "5${T}1${T}3${T}1${T}1${T}1${T}300${T}1500${T}420${T}35${T}88.0${T}Sonnenuntergang"
  echo "5${T}1${T}3${T}1${T}1${T}2${T}740${T}1500${T}60${T}35${T}87.5${T}am"
  echo "5${T}1${T}3${T}1${T}1${T}3${T}820${T}1500${T}250${T}35${T}86.9${T}Waldrand,"
  echo "5${T}1${T}4${T}1${T}1${T}1${T}300${T}2000${T}30${T}30${T}31.0${T}o"
  echo "5${T}1${T}4${T}1${T}1${T}2${T}400${T}2000${T}280${T}30${T}52.0${T}Xylophonia"
  echo "5${T}1${T}4${T}1${T}1${T}3${T}700${T}2000${T}60${T}30${T}20.0${T}~=#"
} > "$2.tsv"
