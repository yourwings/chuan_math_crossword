import {generateBoardDigits} from './engine.mjs'
// 游戏变量
let gameBoard = [];
let currentNumber = 1;
let selectedCells = [];
let timer;
let seconds = 0;
let gameStarted = false;
let foundNumbers = [];
let messageTimeout;
let totalSelections = 0;

// 棋盘大小常量
const BOARD_SIZE = 18;
const MAX_NUMBER = 99;

// DOM元素
const gameBoardElement = document.getElementById('game-board');
const timerElement = document.getElementById('timer');
const currentNumberElement = document.getElementById('current-number');
const selectionCountElement = document.getElementById('selection-count');
const gameStatusElement = document.getElementById('game-status');
const startButton = document.getElementById('start-btn');
const restartButton = document.getElementById('restart-btn');
const zoomButton = document.getElementById('zoom-btn');
zoomButton.onclick = () => {
    const enlarged = gameBoardElement.classList.toggle('enlarged');
    zoomButton.textContent = enlarged ? '完整棋盘' : '放大棋盘';
    zoomButton.setAttribute('aria-pressed', String(enlarged));
};
const backButton = document.getElementById('back-btn');
const toggleRulesButton = document.getElementById('toggle-rules');
const rulesContent = document.getElementById('rules-content');
const gameOverModal = document.getElementById('game-over-modal');
const gameResultElement = document.getElementById('game-result');
const playAgainButton = document.getElementById('play-again-btn');
const returnHomeButton = document.getElementById('return-home-btn');

// 初始化游戏
function initializeGame() {
    // 重置游戏状态
    gameBoard = [];
    currentNumber = 1;
    selectedCells = [];
    seconds = 0;
    gameStarted = true;
    foundNumbers = [];
    clearTimeout(messageTimeout);
    totalSelections = 0;
    
    // 更新UI
    timerElement.textContent = '时间: 00:00';
    currentNumberElement.textContent = `当前寻找: ${currentNumber}`;
    updateSelectionCount();
    gameStatusElement.textContent = currentNumber < 10 ? '点一格，找出目标数字。' : '先点十位，再点上下左右相邻的个位。';
    
    zoomButton.hidden = false;
    generateBoard();
    gameBoardElement.scrollTo(0, 0);
    
    // 开始计时器
    if (timer) clearInterval(timer);
    timer = setInterval(updateTimer, 1000);
    
    // 启用重新开始按钮
    restartButton.disabled = false;
    startButton.disabled = true;
}

// 生成棋盘
function generateBoard() {
    gameBoardElement.innerHTML = '';
    const board = generateBoardDigits();

    // 创建棋盘UI
    for (let i = 0; i < BOARD_SIZE; i++) {
        for (let j = 0; j < BOARD_SIZE; j++) {
            const cell = document.createElement('div');
            cell.className = 'cell';
            cell.dataset.row = i;
            cell.dataset.col = j;
            cell.dataset.value = board[i][j];
            cell.textContent = board[i][j];
            
            // 添加点击事件
            cell.addEventListener('click', handleCellClick);
            
            gameBoardElement.appendChild(cell);
        }
    }
    
    // 保存棋盘数据
    gameBoard = board;
    
}

// 处理格子点击
function handleCellClick(event) {
    if (!gameStarted) return;
    
    const cell = event.target;
    const row = parseInt(cell.dataset.row);
    const col = parseInt(cell.dataset.col);
    const value = parseInt(cell.dataset.value);
    
    // 如果格子已经被选中，取消选中
    if (cell.classList.contains('selected')) {
        cell.classList.remove('selected');
        selectedCells = selectedCells.filter(c => c.element !== cell);
        updateSelectionCount();
        gameStatusElement.textContent = selectedCells.length ? '再点上下左右相邻的个位。' : '重新选一格。';
        return;
    }
    
    if ((currentNumber < 10 || selectedCells.length === 2) && selectedCells.length) {
        selectedCells.forEach(c => c.element.classList.remove('selected'));
        selectedCells = [];
    }
    if (selectedCells.length === 1) {
        const firstCell = selectedCells[0];
        const isAdjacent = (
            (firstCell.row === row && Math.abs(firstCell.col - col) === 1) || // 左右相邻
            (firstCell.col === col && Math.abs(firstCell.row - row) === 1)    // 上下相邻
        );
        
        // 如果不相邻，清空第一个选择
        if (!isAdjacent) {
            selectedCells[0].element.classList.remove('selected');
            selectedCells = [];
        }
    }
    
    // 选中当前格子
    cell.classList.add('selected');
    selectedCells.push({
        element: cell,
        row: row,
        col: col,
        value: value
    });
    
    // 更新选中计数
    updateSelectionCount();
    totalSelections++;
    
    // 检查是否满足当前要找的数字
    checkSelection();
}

// 更新选中计数
function updateSelectionCount() {
    selectionCountElement.textContent = `已选择: ${selectedCells.length}/${currentNumber < 10 ? 1 : 2}`;
}

// 检查选中的格子是否满足当前要找的数字
function checkSelection() {
    clearTimeout(messageTimeout);
    const [first, second] = selectedCells;
    if (currentNumber >= 10 && !second) {
        gameStatusElement.textContent = '再点上下左右相邻的个位。';
        return;
    }
    const value = second ? first.value * 10 + second.value : first.value;
    if (value === currentNumber) foundNumber();
    else gameStatusElement.textContent = `选中了 ${selectedCells.map(c=>c.value).join('')}，要找的是 ${currentNumber}。`;
}

// 找到数字后的处理
function foundNumber() {
    // 标记找到的格子
    selectedCells.forEach(cell => {
        cell.element.classList.remove('selected');
        cell.element.classList.add('found');
    });
    
    // 记录找到的数字
    foundNumbers.push(currentNumber);
    
    // 清空选中的格子
    selectedCells = [];
    
    currentNumber++;
    updateSelectionCount();
    
    
    // 更新UI
    currentNumberElement.textContent = currentNumber > MAX_NUMBER ? '完成!' : `当前寻找: ${currentNumber}`;
    
    // 显示成功消息
    gameStatusElement.textContent = currentNumber === 10 ? '接下来找 10，先点 1，再点相邻的 0。' : `找到: ${currentNumber - 1}`;
    clearTimeout(messageTimeout);
    messageTimeout = setTimeout(() => {
        if (gameStarted) {
            gameStatusElement.textContent = currentNumber < 10 ? '点一格，找出目标数字。' : '先点十位，再点上下左右相邻的个位。';
        }
    }, 2000);
    
    // 检查游戏是否结束
    if (currentNumber > MAX_NUMBER) {
        endGame();
    }
}

// 更新计时器
function updateTimer() {
    seconds++;
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    timerElement.textContent = `时间: ${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
}

// 结束游戏
function endGame() {
    gameStarted = false;
    clearInterval(timer);
    
    // 显示游戏结果
    const resultText = `
        恭喜你完成了游戏！<br>
        用时: ${formatTime(seconds)}<br>
        总选择次数: ${totalSelections}<br>
        找到的数字: ${foundNumbers.length}个<br>

    `;
    
    gameResultElement.innerHTML = resultText;
    gameOverModal.style.display = 'flex';
}

// 格式化时间
function formatTime(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

// 事件监听器
startButton.addEventListener('click', () => {
    initializeGame();
});

restartButton.addEventListener('click', () => {
    initializeGame();
});

backButton.addEventListener('click', () => {
    window.location.href = '../index.html';
});

toggleRulesButton.addEventListener('click', () => {
    if (rulesContent.style.display === 'none') {
        rulesContent.style.display = 'block';
        toggleRulesButton.textContent = '隐藏规则';
    } else {
        rulesContent.style.display = 'none';
        toggleRulesButton.textContent = '显示规则';
    }
});

playAgainButton.addEventListener('click', () => {
    gameOverModal.style.display = 'none';
    initializeGame();
});

returnHomeButton.addEventListener('click', () => {
    window.location.href = '../index.html';
});

// 初始页面设置
document.addEventListener('DOMContentLoaded', () => {
    restartButton.disabled = true;
});