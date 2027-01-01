cmake_minimum_required(VERSION 3.16)
project(zlab_engine_sdk C)
set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)

add_library(zlab_sdk STATIC
  src/zlab_int8w.c
  src/zlab_brains.c
  src/zlab_heightfield.c
  src/zlab_crowd.c
)
target_include_directories(zlab_sdk PUBLIC include)
if(NOT MSVC)
  target_compile_options(zlab_sdk PRIVATE -O3 -Wall -Wextra -Werror)
  target_link_libraries(zlab_sdk PUBLIC m)
endif()

add_executable(test_int8w_parity tests/test_int8w_parity.c)
target_link_libraries(test_int8w_parity PRIVATE zlab_sdk)

add_executable(test_heightfield tests/test_heightfield.c)
target_link_libraries(test_heightfield PRIVATE zlab_sdk)

add_executable(test_horde_10k tests/test_horde_10k.c)
target_link_libraries(test_horde_10k PRIVATE zlab_sdk)
