// TỆP SINH TỰ ĐỘNG bởi cong-cu/cap_nhat_khuyen_mai.py — không sửa tay (chạy lại script).
// Nguồn: Muse nghiên cứu trên web; mỗi mục có ngày kiểm và link nguồn. Chỉ là đầu mối, chưa kiểm ưu đãi có thật.
import type { MucKm } from './khuyen-mai-kieu'

export const KM_DU_LIEU: MucKm[] = [
  {
    "provider": "Z.ai (GLM)",
    "kind": "free_ongoing",
    "limits": "GLM-4.7-Flash, GLM-4.5-Flash, GLM-4.6V-Flash giá $0 input/output; Z.ai không công bố RPM/RPD cố định, chỉ giới hạn đồng thời động (chưa kiểm được con số)",
    "signup_requirements": "Không cần thẻ cho model free theo nguồn theo dõi; SĐT: chưa kiểm được; quốc gia: nền tảng quốc tế z.ai, Việt Nam chưa kiểm được trong danh sách chính thức riêng",
    "best_models": [
      "glm-4.7-flash",
      "glm-4.6v-flash",
      "glm-4.5-flash"
    ],
    "expires": null,
    "signup_url": "https://z.ai",
    "source_url": "https://llms.free/apis/z-ai",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "NVIDIA NIM (build.nvidia.com)",
    "kind": "free_ongoing",
    "limits": "Không còn credit; giới hạn theo tốc độ, NVIDIA không công bố chính thức RPM/ngày — thực tế nhiều tài khoản báo ~40 yêu cầu/phút, khác theo model (con số 40 chưa kiểm được trên trang chính thức); không công bố hạn token/ngày",
    "signup_requirements": "Tài khoản NVIDIA Developer Program, không cần thẻ; một số tài khoản có thể phải xác minh SĐT bằng SMS; Việt Nam: chưa kiểm được danh sách quốc gia chính thức riêng; chỉ prototyping/evaluation, production cần AI Enterprise",
    "best_models": [
      "Nemotron 3 Ultra",
      "GLM-5.3 Flash",
      "Kimi K3.1 Pro"
    ],
    "expires": null,
    "signup_url": "https://build.nvidia.com",
    "source_url": "https://klymentiev.com/blog/nvidia-nim-free-credits",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "Google AI Studio (Gemini API)",
    "kind": "free_ongoing",
    "limits": "Theo model/project, reset nửa đêm giờ Pacific; Google không công bố công khai RPM/RPD cho Flash (chỉ xem trong AI Studio sau đăng nhập — chưa kiểm được). Nguồn theo dõi 21/11/2026: Flash ~5 RPM/20 RPD, Flash-Lite 15 RPM/500 RPD, Gemma 4 30 RPM/16.000 TPM/14.400 RPD/model; Gemini Decision 1 công khai 200 RPM/50.000 TPM/10.000 RPD",
    "signup_requirements": "Tài khoản Google, không cần thẻ cho free tier; SĐT theo chính sách tài khoản Google (chưa kiểm được riêng cho API); Việt Nam nằm trong danh sách vùng hỗ trợ Gemini API/AI Studio; dữ liệu free tier có thể được dùng cải thiện sản phẩm",
    "best_models": [
      "Gemini 3.8 Flash",
      "Gemini 3.5 Flash-Lite",
      "Gemma 4 31B"
    ],
    "expires": null,
    "signup_url": "https://aistudio.google.com",
    "source_url": "https://www.aiblogly.com/how-to-get-ai-api-keys-for-free",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "OpenAI API (complimentary tokens khi chia sẻ dữ liệu)",
    "kind": "free_ongoing",
    "limits": "Chỉ tổ chức đủ điều kiện + bật chia sẻ input/output + có số dư dương: Build (đã mua ≥$5) 250.000 token/ngày nhóm model lớn và 2,5 triệu/ngày nhóm mini; Launch/Grow (đã mua ≥$100) 1 triệu và 10 triệu/ngày; reset 00:00 UTC",
    "signup_requirements": "Cần mua credit trước (tối thiểu $5) nên cần phương thức thanh toán; điều kiện đủ tư cách không bảo đảm cho mọi tài khoản (chưa kiểm được trước khi đăng nhập); Việt Nam nằm trong danh sách nước hỗ trợ OpenAI API; dữ liệu chia sẻ dùng huấn luyện/đánh giá",
    "best_models": [
      "gpt-5.4-mini (nhóm mini)",
      "gpt-6.1-sol (nhóm lớn, nếu đủ điều kiện)"
    ],
    "expires": "Không công bố ngày hết hạn; OpenAI nói báo trước 30 ngày nếu chấm dứt theo nguồn theo dõi",
    "signup_url": "https://platform.openai.com",
    "source_url": "https://byoklist.com/guides/free-openai-api-key",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "Alibaba Cloud Model Studio (Qwen)",
    "kind": "one_time_credit",
    "limits": "Mỗi model đủ điều kiện thường 1.000.000 token miễn phí riêng theo model (không gộp/chuyển), chỉ vùng Singapore, chỉ real-time inference; hết quota tự chuyển pay-as-you-go",
    "signup_requirements": "Cần tài khoản Alibaba Cloud và hoàn thiện thông tin tài khoản trước kích hoạt; thẻ/SĐT cụ thể cho Việt Nam: chưa kiểm được; dùng endpoint Singapore từ Việt Nam: chưa kiểm được giới hạn quốc gia riêng",
    "best_models": [
      "qwen4-max",
      "qwen3.8-max",
      "qwen3.7-plus"
    ],
    "expires": "90 ngày từ kích hoạt Model Studio / ngày model phát hành / ngày duyệt truy cập (mốc muộn nhất)",
    "signup_url": "https://www.alibabacloud.com",
    "source_url": "https://www.alibabacloud.com/help/en/model-studio/new-free-quota",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "Nebius Token Factory (Builder Program)",
    "kind": "one_time_credit",
    "limits": "$25 credit Token Factory (+ $25 Tavily theo điều khoản; chương trình còn quảng bá credit khác) sau đăng ký/xác minh; RPM/TPM cụ thể: chưa kiểm được",
    "signup_requirements": "Đăng ký form + xác minh email, sàng lọc quốc gia/sanctions; không cần thẻ để nhận theo nguồn theo dõi nhưng lập billing Token Factory có thể cần thẻ ngân hàng (chưa kiểm được thống nhất); Việt Nam đủ điều kiện hay không: chưa kiểm được; chỉ prototyping, không production/doanh thu",
    "best_models": [
      "Model mở trên Token Factory (tên model tốt nhất: chưa kiểm được)"
    ],
    "expires": "90 ngày sau cấp",
    "signup_url": "https://dev.nebius.com/builders",
    "source_url": "https://nebius.com/builders-terms-and-conditions",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "Novita AI",
    "kind": "limited_promotion",
    "limits": "Apodex 1.1 Mini $0 input/output dạng launch promotion; rate limit và ngày kết thúc không công bố (chưa kiểm được); voucher người dùng mới có nhắc tới nhưng số tiền hiện tại chưa kiểm được",
    "signup_requirements": "Không cần thẻ cho model free theo nguồn theo dõi; SĐT/quốc gia Việt Nam: chưa kiểm được",
    "best_models": [
      "apodex/apodex-1.1-mini"
    ],
    "expires": "Chưa kiểm được (không công bố ngày hết hạn)",
    "signup_url": "https://novita.ai",
    "source_url": "https://blogs.novita.ai/apodex-1-1-mini-on-novita-ai-api-quickstart-pricing/",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "Groq",
    "kind": "free_ongoing",
    "limits": "Từ 14/12/2026: model chat chính 10 yêu cầu/phút, 100 yêu cầu/ngày, 8.000 token/phút, 200.000 token/ngày mỗi model (gpt-oss-120b/20b, qwen3.8-27b); tính theo tổ chức",
    "signup_requirements": "Không cần thẻ cho Free plan; SĐT/quốc gia Việt Nam: chưa kiểm được danh sách chính thức riêng",
    "best_models": [
      "openai/gpt-oss-120b",
      "qwen/qwen3.8-27b"
    ],
    "expires": null,
    "signup_url": "https://console.groq.com",
    "source_url": "https://console.groq.com/docs/rate-limits",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "OpenRouter (:free)",
    "kind": "free_ongoing",
    "limits": "20 yêu cầu/phút và 50 yêu cầu/ngày (UTC) cho model :free; tăng 1.000/ngày sau khi tài khoản đã mua tổng ≥$10 credit (ngưỡng thực tế từ $9); yêu cầu lỗi cũng tính vào hạn ngày",
    "signup_requirements": "Không cần mua credit/thẻ cho 50/ngày; SĐT/quốc gia Việt Nam: chưa kiểm được danh sách chính thức riêng",
    "best_models": [
      "openrouter/free",
      "Nemotron 3 Ultra (free)",
      "Gemma 4 (free)"
    ],
    "expires": null,
    "signup_url": "https://openrouter.ai",
    "source_url": "https://openrouter.ai/collections/free-models",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "Cloudflare Workers AI",
    "kind": "free_ongoing",
    "limits": "10.000 Neurons/ngày miễn phí cho cả Workers Free và Paid, reset 00:00 UTC (~$0,11/ngày theo giá $0,011/1.000 Neurons); text generation thường 300 yêu cầu/phút với model không cần Workers Paid theo nguồn theo dõi; một số model mới chỉ Workers Paid",
    "signup_requirements": "Tài khoản Cloudflare; Workers Free $0, thẻ có bắt buộc hay không: chưa kiểm được; SĐT/quốc gia Việt Nam: chưa kiểm được",
    "best_models": [
      "@cf/openai/gpt-oss-120b",
      "@cf/google/gemma-4-26b-a4b-it",
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
    ],
    "expires": null,
    "signup_url": "https://dash.cloudflare.com",
    "source_url": "https://developers.cloudflare.com:2083/workers-ai/platform/pricing/",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "SambaNova Cloud",
    "kind": "free_ongoing",
    "limits": "20 yêu cầu/phút, 20 yêu cầu/ngày, 200.000 token/ngày — tính riêng từng model trong bảng Free tier; model là Preview, chỉ evaluation",
    "signup_requirements": "Free tier áp dụng khi chưa liên kết phương thức thanh toán (không cần thẻ); SĐT/quốc gia Việt Nam: chưa kiểm được",
    "best_models": [
      "gpt-oss-120b",
      "gemma-4-31B-it"
    ],
    "expires": null,
    "signup_url": "https://cloud.sambanova.ai",
    "source_url": "https://docs.sambanova.ai/docs/en/models/rate-limits",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "Cohere",
    "kind": "free_ongoing",
    "limits": "Trial key: tối đa 1.000 API calls/tháng; Chat 20 yêu cầu/phút/model; Embed 2.000 inputs/phút; Rerank 10/phút; không dùng production/thương mại",
    "signup_requirements": "Đăng ký dashboard nhận trial key; thẻ/SĐT/quốc gia Việt Nam: chưa kiểm được trên trang rate-limit chính thức",
    "best_models": [
      "Command A+",
      "Command A Reasoning",
      "Command A"
    ],
    "expires": null,
    "signup_url": "https://dashboard.cohere.com",
    "source_url": "https://docs.cohere.com/docs/rate-limits",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "AI21 Labs (Jamba)",
    "kind": "one_time_credit",
    "limits": "$10 credit trial; trang pricing ghi 7 ngày (một trang docs ghi 3 tháng — mâu thuẫn, chưa kiểm được mốc áp dụng cho tài khoản mới); Jamba Large/Mini 10 RPS/200 RPM theo nguồn theo dõi",
    "signup_requirements": "Không cần thẻ; SĐT/quốc gia Việt Nam: chưa kiểm được; trial chỉ evaluation nội bộ",
    "best_models": [
      "jamba-mini",
      "jamba-large"
    ],
    "expires": "7 ngày theo trang pricing (xem ghi chú mâu thuẫn ở hạn mức)",
    "signup_url": "https://www.ai21.com/pricing/",
    "source_url": "https://freellmapihub.com/p/ai21",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "Perplexity API",
    "kind": "one_time_credit",
    "limits": "Một số tài khoản mới nhận $10 credit đăng ký; credit đăng ký một mình không mở Agent API/Orchestrator/batch; RPM/TPM theo tier trả phí, hạn riêng cho credit tặng: chưa kiểm được",
    "signup_requirements": "Không bảo đảm mọi tài khoản đều được $10; thẻ/SĐT/quốc gia Việt Nam: chưa kiểm được",
    "best_models": [
      "Search API (model cụ thể đáng dùng nhất: chưa kiểm được)"
    ],
    "expires": "60 ngày sau khi credit được thêm",
    "signup_url": "https://console.perplexity.ai",
    "source_url": "https://taku.ai/blog/perplexity-api-key",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "Cerebras",
    "kind": "one_time_credit",
    "limits": "$5 credit Free Trial dùng mọi model public; gpt-oss-120b 5 RPM, 30K uncached TPM, 90K total TPM, 1M token/giờ và 1M/ngày; qwen-3.8-27b 300 RPM, 150K uncached TPM, 750K total TPM, không trần giờ/ngày; inkling-2-small 15 RPM, 1M/ngày",
    "signup_requirements": "Bắt buộc thêm phương thức thanh toán đã xác minh mới nhận $5; SĐT/quốc gia Việt Nam: chưa kiểm được",
    "best_models": [
      "gpt-oss-120b",
      "qwen-3.8-27b",
      "inkling-2-small"
    ],
    "expires": "30 ngày sau cấp",
    "signup_url": "https://cloud.cerebras.ai",
    "source_url": "https://inference-docs.cerebras.ai/support/rate-limits",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "SiliconFlow (quốc tế .com)",
    "kind": "one_time_credit",
    "limits": "$1 credit khởi đầu trên nền tảng quốc tế; trang giá quốc tế không liệt kê model free (model free chủ yếu ở .cn và cần xác thực danh tính thật — không tính là dùng được từ Việt Nam, chưa kiểm được); rate limit model free cố định nhưng con số theo model chưa kiểm được",
    "signup_requirements": "Không cần thẻ cho $1 theo nguồn theo dõi; SĐT/quốc gia Việt Nam cho .com: chưa kiểm được",
    "best_models": [
      "Model rẻ trên catalog quốc tế (tên cụ thể: chưa kiểm được)"
    ],
    "expires": "Chưa kiểm được",
    "signup_url": "https://cloud.siliconflow.com",
    "source_url": "https://www.su8.codes/blog/siliconflow-cost-analysis",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "Fireworks AI",
    "kind": "one_time_credit",
    "limits": "$1 starter credit; 10 RPM khi chưa có phương thức thanh toán/không còn credit; hết $1 mà không thêm thanh toán thì tài khoản bị treo",
    "signup_requirements": "Không cần thẻ để bắt đầu dùng $1 theo nguồn theo dõi; SĐT/quốc gia Việt Nam: chưa kiểm được",
    "best_models": [
      "Model serverless rẻ trong catalog (tên cụ thể: chưa kiểm được)"
    ],
    "expires": "Chưa kiểm được (không công bố hạn dùng $1)",
    "signup_url": "https://fireworks.ai",
    "source_url": "https://www.binmage.com/fireworks-ai-free-credits/",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "Meta Model API (Muse/Llama)",
    "kind": "expired_promotion",
    "limits": "Muse Ember 1.1 từng free 08–15/12/2026, 150 RPM và 3.000.000 TPM; từ sau 15/12/2026 giá $0,07 input / $0,35 output mỗi 1M token; không thấy free tier thường trực; Llama không chạy trên Model API (tải về tự host)",
    "signup_requirements": "Cần xác minh thẻ thanh toán cho API trả phí theo trải nghiệm nguồn theo dõi; SĐT/quốc gia Việt Nam: chưa kiểm được",
    "best_models": [
      "muse-ember-1.1 (nay trả phí)"
    ],
    "expires": "2026-12-15 23:59 giờ Pacific (đã hết)",
    "signup_url": "https://dev.meta.ai",
    "source_url": "https://dev.meta.ai/docs/pricing-rate-limits",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "Mistral AI",
    "kind": "no_free_tier",
    "limits": "Free mode chỉ có allowance thử Vibe/Studio, KHÔNG gồm API usage; gọi model bằng API key ở Free mode trả HTTP 402 cho tới khi bật pay-as-you-go prepaid hoặc gói trả phí; hạn mức Experiment cũ (1 RPS/500K TPM/1B token/tháng) không còn là điều kiện hiện hành",
    "signup_requirements": "Free mode không cần thẻ nhưng không gọi được API; dùng API cần thẻ/prepaid credit; SĐT/quốc gia Việt Nam: chưa kiểm được",
    "best_models": [
      "Không có model free API"
    ],
    "expires": null,
    "signup_url": "https://console.mistral.ai",
    "source_url": "https://docs.mistral.ai/admin/billing-usage/usage-limits#request-higher-limits",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "GitHub Models",
    "kind": "no_free_tier",
    "limits": "Đã retire toàn bộ 30/07/2026: playground, catalog, inference API và BYOK không còn cho bất kỳ khách hàng nào; hạn mức free cũ không còn hiệu lực",
    "signup_requirements": "Không đăng ký dùng được nữa",
    "best_models": [
      "Không có"
    ],
    "expires": "2026-07-30 (đã đóng)",
    "signup_url": "https://docs.github.com/en/github-models",
    "source_url": "https://docs.github.com/en/github-models",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "Hugging Face Inference Providers",
    "kind": "no_free_tier",
    "limits": "Tài khoản Free: không có credit inference hằng tháng, phải mua credit; PRO $9/tháng gồm $2 credit/tháng; Team/Enterprise $2/seat/tháng",
    "signup_requirements": "Tài khoản free đăng ký được nhưng gọi model cần mua credit (thẻ); SĐT/quốc gia Việt Nam: chưa kiểm được",
    "best_models": [
      "Không có model free qua Inference Providers cho tài khoản Free"
    ],
    "expires": null,
    "signup_url": "https://huggingface.co",
    "source_url": "https://klymentiev.com/blog/huggingface-inference-api",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "Together AI",
    "kind": "no_free_tier",
    "limits": "Docs ghi không có free trial; mua credit lần đầu tối thiểu $15 (lần sau $5), prepaid; một model niêm yết Free nhưng vẫn cần mua lần đầu nên không phải free tier",
    "signup_requirements": "Cần thanh toán $15 lần đầu; SĐT/quốc gia Việt Nam: chưa kiểm được",
    "best_models": [
      "Ternary Bonsai 27B (giá $0 nhưng sau cổng $15)"
    ],
    "expires": null,
    "signup_url": "https://www.together.ai",
    "source_url": "https://aistackguides.com/blog/together-ai-pricing-2026",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "DeepSeek API",
    "kind": "no_free_tier",
    "limits": "Không công bố free tier/trial/credit đăng ký; trả theo token từ số dư nạp (deepseek-flash $0,30 input/$1,20 output mỗi 1M giờ cao điểm, nửa giá ngoài cao điểm theo nguồn kiểm 30/11/2026); 'granted balance' không hứa cho người mới",
    "signup_requirements": "Cần nạp tiền để key hoạt động; phương thức thanh toán từ Việt Nam/SĐT: chưa kiểm được",
    "best_models": [
      "deepseek-flash (trả phí)"
    ],
    "expires": null,
    "signup_url": "https://platform.deepseek.com",
    "source_url": "https://aiforgeguide.com/is-deepseek-api-free/",
    "checked_at": "2026-12-18"
  },
  {
    "provider": "xAI (Grok API)",
    "kind": "no_free_tier",
    "limits": "Không công bố credit đăng ký/free tier hiện hành; $25/tháng beta đã hết cuối 2024, $150/tháng data-sharing không còn trong docs hiện hành; Grok for Startups có credit theo xét duyệt nhưng số tiền không công bố (chưa kiểm được)",
    "signup_requirements": "Cần nạp prepaid credit; startup program cần xét duyệt; SĐT/quốc gia Việt Nam: chưa kiểm được",
    "best_models": [
      "grok-4.7 (trả phí)"
    ],
    "expires": null,
    "signup_url": "https://console.x.ai",
    "source_url": "https://startupcredits.fyi/blog/grok-api/",
    "checked_at": "2026-12-18"
  }
]
