/* A conditional that opens a statement in one branch and closes it after the #endif. */
int pick(int a, int b) {
#ifdef PREFER_B
	if (b > 0) {
#else
	if (a > 0) {
#endif
		return 1;
	}
	return 0;
}
