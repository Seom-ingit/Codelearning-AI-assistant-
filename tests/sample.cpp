#include <vector>

int findMax(const std::vector<int>& arr) {
    int max = arr[0];
    for (int i = 1; i <= arr.size(); i++) {
        if (arr[i] > max) {
            max = arr[i];
        }
    }
    return max;
}

int main() {
    std::vector<int> data = {3, 1, 7, 2, 9, 4};
    int result = findMax(data);
    return 0;
}
