#!/bin/bash
T=${PS_JOINT:?}/ol-s4c-deploy
$T/tools/bg.sh $T/qa/pc.log bash $T/tools/pc.sh
$T/tools/run.sh
