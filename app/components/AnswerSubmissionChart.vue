<template>
  <div>
    <Bar :data="chartData" :options="chartOptions" />
  </div>
</template>

<script setup>
import { Bar } from "vue-chartjs";

const props = defineProps({
  options: {
    type: Object,
    required: true,
    default: () => {
      return {};
    },
  },
  optionsMedia: {
    type: String,
    required: true,
    default: "",
  },
  responses: {
    type: Array,
    required: true,
    default: () => {
      return [];
    },
  },
});

const chartData = computed(() => {
  if (props.options && props.responses) {
    const backgroundColors = [];
    const response = Object.keys(props.options)?.reduce(
      (responses, option) => {
        responses[option] = 0;

        if (props.options[option].isAnswer) {
          backgroundColors.push("#17B169");
        } else {
          backgroundColors.push("#fd5c63");
        }
        return responses;
      },
      { "Not Attempted": 0 }
    );
    backgroundColors.push("#FFCC00");

    const responses = props.responses?.reduce((acc, response) => {
      const { String: answer, Valid } = response.answers;

      if (!Valid || answer === "") {
        // Increment "Not Attempted" count if the answer is invalid or empty
        acc["Not Attempted"]++;
      } else {
        // The answer is a list of keys, "[2]" or "[1,3]": count each one.
        answer
          .replace(/\[|\]/g, "")
          .split(",")
          .map((key) => parseInt(key, 10))
          .forEach((key) => {
            if (acc[key] !== undefined) acc[key]++;
          });
      }

      return acc;
    }, response);

    return {
      labels: Object.keys(responses),
      datasets: [
        {
          datalabels: {
            labels: {
              title: null,
            },
          },
          data: Object.values(responses),
          backgroundColor: backgroundColors,
          borderWidth: 1,
          borderRadius: 5,
          barThickness: 30,
        },
      ],
    };
  }
});
const chartOptions = ref({
  responsive: true,
  maintainAspectRatio: false,
  scales: {
    x: {
      grid: {
        display: false,
      },
      ticks: {
        callback: function (value) {
          const val = this.getLabelForValue(value);
          if (props.optionsMedia == "text") {
            let xAxisName = props.options[val]?.value || "Not Attempted";
            if (xAxisName.length > 15) {
              xAxisName = xAxisName.slice(0, 15) + "...";
            }
            return xAxisName;
          }
          const mapping = {
            1: "Option A",
            2: "Option B",
            3: "Option C",
            4: "Option D",
            5: "Option E",
          };
          const xAxisName = mapping[val] || "Not Attempted";

          return xAxisName;
        },
      },
    },
    y: {
      beginAtZero: true,
      ticks: {
        stepSize: 1,
      },
    },
  },
  plugins: {
    legend: {
      display: false,
    },
  },
});
</script>
