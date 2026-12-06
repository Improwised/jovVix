<template>
  <div class="flex flex-col gap-5">
    <div class="flex flex-col gap-2">
      <label
        for="edit-question-text"
        class="font-body text-xs font-bold uppercase tracking-wide text-jv-ink"
      >
        Question
      </label>
      <input
        id="edit-question-text"
        v-model="editableQuestion.question"
        placeholder="Edit Question"
        class="jv-card w-full border-2 border-jv-ink bg-jv-white px-4 py-3 font-body text-base font-bold text-jv-ink shadow-brutal-sm transition-all focus:translate-x-[1px] focus:translate-y-[1px] focus:shadow-none"
      />
    </div>

    <div
      v-if="editableQuestion.question_media === 'image'"
      class="flex flex-col gap-3"
    >
      <label
        class="jv-focus-within jv-card flex w-fit cursor-pointer items-center gap-2 border-2 border-jv-ink bg-jv-yellow px-4 py-2 font-headings text-sm text-jv-ink shadow-brutal-sm transition-transform hover:rotate-[1deg] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
      >
        <Camera class="size-4" :stroke-width="2.4" />
        {{ processingImage ? "Processing…" : "Replace Image" }}
        <input
          id="image-attachment-question"
          type="file"
          accept="image/*"
          class="sr-only"
          :name="editableQuestion.question_id"
          :disabled="processingImage"
          @change="onImageChange"
        />
      </label>
      <div v-if="editableQuestion.resource" class="flex justify-center">
        <NuxtImg
          :src="editableQuestion.resource"
          :alt="editableQuestion.question"
          class="max-h-[240px] w-auto border-2 border-jv-ink bg-jv-white object-contain shadow-brutal-sm"
        />
      </div>
    </div>

    <CodeBlockComponent
      v-if="editableQuestion.question_media === 'code'"
      :code="editableQuestion.resource"
      :read-only="false"
      @code-change="changeCode"
    />

    <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div
        v-for="(option, order) in props.question.options"
        :key="order"
        class="jv-card flex flex-col gap-3 border-2 border-jv-ink bg-jv-white p-4 shadow-brutal-sm"
      >
        <div
          v-if="props.question.options_media === 'image'"
          class="flex flex-col gap-2"
        >
          <label
            class="jv-focus-within jv-card flex w-fit cursor-pointer items-center gap-2 border-2 border-jv-ink bg-jv-yellow-soft px-3 py-1.5 font-headings text-xs text-jv-ink shadow-brutal-sm transition-transform hover:rotate-[1deg] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
          >
            <Camera class="size-3.5" :stroke-width="2.4" />
            Option {{ order }}
            <input
              :id="`image-attachment-option-${order}`"
              type="file"
              accept="image/*"
              class="sr-only"
              :name="`${order}_${props.question.question_id}`"
              :disabled="processingImage"
              @change="onImageChange"
            />
          </label>
          <div v-if="editableOptions[order]" class="flex justify-center">
            <NuxtImg
              :src="editableOptions[order]"
              :alt="option"
              class="max-h-[160px] w-auto border-2 border-jv-ink bg-jv-white object-contain shadow-brutal-sm"
            />
          </div>
        </div>

        <CodeBlockComponent
          v-if="editableQuestion.options_media === 'code'"
          :code="option"
          :read-only="false"
          :option-order="Number(order)"
          @code-change="changeCode"
        />

        <input
          v-if="editableQuestion.options_media === 'text'"
          v-model="editableOptions[order]"
          :aria-label="`Option ${order}`"
          placeholder="Edit Option"
          class="jv-card w-full border-2 border-jv-ink bg-jv-white px-3 py-2 font-body text-sm text-jv-ink shadow-brutal-sm transition-all focus:translate-x-[1px] focus:translate-y-[1px] focus:shadow-none"
        />

        <label
          v-if="props.question.question_type_id == 1"
          class="inline-flex cursor-pointer items-center gap-2 font-body text-sm font-bold text-jv-ink"
        >
          <input
            :id="`correct-${order}`"
            v-model="picked"
            type="radio"
            :value="order"
            class="size-4 accent-jv-coral"
          />
          Correct answer
        </label>
        <label
          v-else-if="props.question.question_type_id == 3"
          class="inline-flex cursor-pointer items-center gap-2 font-body text-sm font-bold text-jv-ink"
        >
          <input
            :id="`correct-${order}`"
            v-model="checkedNames"
            type="checkbox"
            :value="Number(order)"
            class="size-4 accent-jv-coral"
          />
          Correct answer
        </label>
      </div>
    </div>

    <p
      v-if="answersError"
      role="alert"
      class="font-body text-sm font-bold text-jv-coral"
    >
      {{ answersError }}
    </p>

    <div class="flex justify-end">
      <button
        type="button"
        class="jv-card inline-flex h-11 items-center justify-center gap-2 border-2 border-jv-ink bg-jv-coral px-6 font-headings text-base text-white shadow-brutal-sm transition-transform hover:rotate-[1deg] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
        @click="updateQuestion"
      >
        <Save class="size-4" :stroke-width="2.4" />
        Save Changes
      </button>
    </div>
  </div>
</template>

<script setup>
import { usePush } from "notivue";
import { Camera, Save } from "lucide-vue-next";

const url = useRuntimeConfig().public;
const headers = useRequestHeaders(["cookie"]);
const toast = usePush();
const { pickImageFile } = useImagePicker();

const props = defineProps({
  question: {
    type: Object,
    required: true,
    default: () => ({}),
  },
  quizId: {
    type: String,
    required: false,
    default: "",
  },
  questionId: {
    type: String,
    required: false,
    default: "",
  },
});

const editableQuestion = ref({ ...props.question });
const editableOptions = ref({ ...props.question.options });
const correctAnswers = ref(props.question.correct_answer);
const checkedNames = ref(JSON.parse(correctAnswers.value));
const picked = ref(checkedNames.value[0]);
const processingImage = ref(false);
const answersError = ref("");
const isMultiple = Number(props.question.question_type_id) === 3;

const changeCode = (data, order) => {
  if (order) {
    editableOptions.value[order] = data;
    return;
  }
  editableQuestion.value.resource = data;
};

const onImageChange = async (e) => {
  if (e.target.files.length === 0) {
    toast.error("Please select a file to upload.");
    return;
  }

  processingImage.value = true;
  const pickedImage = await pickImageFile(e.target.files[0]).finally(() => {
    processingImage.value = false;
  });

  if (!pickedImage) {
    e.target.value = "";
    return;
  }

  if (e.target.id.startsWith("image-attachment-option")) {
    const order = e.target.name[0];
    editableOptions.value[order] = pickedImage.dataUrl;
  } else {
    editableQuestion.value.resource = pickedImage.dataUrl;
  }
};

const updateQuestion = async () => {
  if (isMultiple && checkedNames.value.length < 2) {
    answersError.value = "Tick two or more correct answers.";
    return;
  }
  answersError.value = "";
  try {
    const payload = {
      question: editableQuestion.value.question,
      type: props.question.question_type_id,
      options: editableOptions.value,
      answers:
        props.question.question_type_id === 1
          ? [Number(picked.value)]
          : checkedNames.value.map(Number).sort((a, b) => a - b),
      points: props.question.points,
      duration_in_seconds: props.question.duration_in_seconds,
      question_media: props.question.question_media,
      options_media: props.question.options_media,
      resource: editableQuestion.value.resource,
    };

    await $fetch(
      `${url.apiUrl}/quizzes/${props.quizId}/questions/${props.questionId}`,
      {
        method: "PUT",
        headers: headers,
        body: payload,
        credentials: "include",
      }
    );
    toast.success("Question updated successfully!");
  } catch (error) {
    console.error("Failed to update the question", error);
    toast.error("Failed to update the question.");
  }
};
</script>
