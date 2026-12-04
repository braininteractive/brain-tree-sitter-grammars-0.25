cmake_minimum_required(VERSION 3.16)

#[==================================================================[
#                       Section banner                              #
]==================================================================]

#[[#note: a bracket comment whose content starts with a hash]]

set(_version "1.2.3")
if(_version MATCHES [=[^([0-9]+)\.([0-9]+)[;\]]=])
  message(STATUS "major: ${CMAKE_MATCH_1}")
endif()

string(REGEX REPLACE [[\]]] "" _clean "${_version}")
